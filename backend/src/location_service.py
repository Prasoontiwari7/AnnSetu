"""Amazon Location Service handlers for place search and commute routing.

Request/response contracts mirror frontend/src/lib/location.js:
  - POST /location/search {"QueryText": str, "BiasPosition"?: [lon, lat]}
    -> {"places": [{"label": str, "position": [lon, lat], "placeId": str, "address": str}]}
  - POST /location/route {"Origin": [lon, lat], "Destination": [lon, lat], "TravelMode"?: str}
    TravelMode accepts 'Car' and 'Walking'; 'Motorcycle'/'Two-wheeler' is mapped to 'Car'
    because the HERE data source rejects other modes with ValidationException.
    -> {"distanceKm": float, "durationMin": int, "polyline": [[lon, lat]], "origin": [lon, lat], "destination": [lon, lat]}
"""

import json
import os

import boto3
from botocore.exceptions import ClientError

from common import ok, error, get_caller

LOCATION = boto3.client("location")

# The HERE data source behind AnnSetuRouteCalculator only supports Car and Walking;
# anything else (Motorcycle, Bicycle, Truck) raises ValidationException.
TRAVEL_MODES = {"Car", "Walking"}
TRAVEL_MODE_ALIASES = {
    "Motorcycle": "Car",
    "Two-wheeler": "Car",
    "Two Wheeler": "Car",
    "Bike": "Car",
    "Scooter": "Car",
    "Walk": "Walking",
}
MAX_PLACE_RESULTS = 5
FILTER_COUNTRIES = ["IND"]
DEFAULT_TRAVEL_MODE = "Car"


def _parse_position(value, field_name):
    if not isinstance(value, (list, tuple)) or len(value) != 2:
        raise ValueError(f"{field_name} must be a [longitude, latitude] pair")
    try:
        lon = float(value[0])
        lat = float(value[1])
    except (TypeError, ValueError):
        raise ValueError(f"{field_name} must contain numeric coordinates")
    if not -180.0 <= lon <= 180.0 or not -90.0 <= lat <= 90.0:
        raise ValueError(f"{field_name} coordinates are out of range")
    return [lon, lat]


def _load_body(event):
    try:
        body = json.loads(event.get("body") or "{}")
    except json.JSONDecodeError:
        return None
    return body if isinstance(body, dict) else None


def search_handler(event, context):
    caller = get_caller(event)
    if not caller.get("user_id"):
        return error("UNAUTHORIZED", "Missing required JWT claims", 401)

    body = _load_body(event)
    if body is None:
        return error("INVALID_JSON", "Request body must be valid JSON", 400)

    query_text = body.get("QueryText") or body.get("Text") or ""
    if not isinstance(query_text, str) or not query_text.strip():
        return error("VALIDATION_ERROR", "QueryText is required and must be a non-empty string", 400)
    if len(query_text.strip()) > 200:
        return error("VALIDATION_ERROR", "QueryText must be at most 200 characters", 400)

    search_request = {
        "IndexName": os.environ["PLACE_INDEX_NAME"],
        "Text": query_text.strip(),
        "MaxResults": MAX_PLACE_RESULTS,
        "FilterCountries": FILTER_COUNTRIES,
    }
    if body.get("BiasPosition") is not None:
        try:
            search_request["BiasPosition"] = _parse_position(body["BiasPosition"], "BiasPosition")
        except ValueError as exc:
            return error("VALIDATION_ERROR", str(exc), 400)

    try:
        response = LOCATION.search_place_index_for_text(**search_request)
    except ClientError as err:
        return error(
            "PLACE_SEARCH_FAILED",
            "Place search failed: " + str(err.response["Error"]["Code"]),
            502,
        )

    places = []
    for item in response.get("Results") or []:
        place = item.get("Place") or {}
        position = (place.get("Geometry") or {}).get("Point")
        if not position:
            continue
        address = ", ".join(
            part
            for part in (
                place.get("Street"),
                place.get("Neighborhood"),
                place.get("Municipality"),
                place.get("SubRegion"),
                place.get("Region"),
                place.get("Country"),
            )
            if part
        )
        places.append(
            {
                "label": place.get("Label") or item.get("PlaceId"),
                "position": position,
                "placeId": item.get("PlaceId"),
                "address": address,
            }
        )

    return ok({"places": places})


def route_handler(event, context):
    caller = get_caller(event)
    if not caller.get("user_id"):
        return error("UNAUTHORIZED", "Missing required JWT claims", 401)

    body = _load_body(event)
    if body is None:
        return error("INVALID_JSON", "Request body must be valid JSON", 400)

    travel_mode = TRAVEL_MODE_ALIASES.get(body.get("TravelMode") or DEFAULT_TRAVEL_MODE)
    if travel_mode not in TRAVEL_MODES:
        return error(
            "VALIDATION_ERROR",
            "TravelMode must be 'Car' or 'Walking' (two-wheeler trips are routed as Car).",
            400,
        )

    try:
        origin = _parse_position(body.get("Origin"), "Origin")
        destination = _parse_position(body.get("Destination"), "Destination")
    except ValueError as exc:
        return error("VALIDATION_ERROR", str(exc), 400)

    try:
        response = LOCATION.calculate_route(
            CalculatorName=os.environ["ROUTE_CALCULATOR_NAME"],
            DeparturePosition=origin,
            DestinationPosition=destination,
            TravelMode=travel_mode,
            DistanceUnit="Kilometers",
            IncludeLegGeometry=True,
        )
    except ClientError as err:
        code = err.response["Error"]["Code"]
        if code == "ValidationException":
            detail = err.response["Error"].get("Message") or "unsupported route request"
            return error(
                "ROUTE_VALIDATION_FAILED",
                "AWS Location could not validate this route: " + detail
                + " Use Car or Walking travel mode and endpoints inside India.",
                400,
            )
        return error(
            "ROUTE_CALCULATION_FAILED",
            "Route calculation failed: " + code,
            502,
        )

    summary = response.get("Summary") or {}
    legs = response.get("Legs") or []
    polyline = (legs[0].get("Geometry") or {}).get("LineString") if legs else None
    duration_seconds = float(summary.get("DurationSeconds") or 0)

    return ok(
        {
            "distanceKm": round(float(summary.get("Distance") or 0), 1),
            "durationMin": max(1, round(duration_seconds / 60)),
            "polyline": polyline or [],
            "origin": origin,
            "destination": destination,
        }
    )
