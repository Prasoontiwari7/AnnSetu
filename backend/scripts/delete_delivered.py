#!/usr/bin/env python3
"""Safely list or delete DELIVERED donations from the AnnSetu DynamoDB table.

Defaults to dry-run mode. Pass --execute to actually delete matching items.
"""

import argparse
import os
import sys

import boto3
from boto3.dynamodb.conditions import Attr

REGION = "ap-south-1"


def scan_delivered_items(table):
    """Scan all items where status == 'DELIVERED', handling pagination."""
    items = []
    scan_kwargs = {
        "FilterExpression": Attr("status").eq("DELIVERED"),
    }
    while True:
        resp = table.scan(**scan_kwargs)
        items.extend(resp.get("Items", []))
        last_key = resp.get("LastEvaluatedKey")
        if not last_key:
            break
        scan_kwargs["ExclusiveStartKey"] = last_key
    return items


def main():
    parser = argparse.ArgumentParser(
        description="Dry-run or delete DELIVERED items from AnnSetu DynamoDB table."
    )
    parser.add_argument(
        "--table",
        default=os.environ.get("TABLE_NAME") or os.environ.get("ANNSETU_TABLE_NAME"),
        help="DynamoDB table name (or set TABLE_NAME / ANNSETU_TABLE_NAME env var).",
    )
    parser.add_argument(
        "--execute",
        action="store_true",
        help="Actually delete matching DELIVERED items. Without this flag, runs in dry-run mode.",
    )
    args = parser.parse_args()

    if not args.table:
        print("Error: --table or TABLE_NAME env var is required.", file=sys.stderr)
        sys.exit(1)

    dynamodb = boto3.resource("dynamodb", region_name=REGION)
    table = dynamodb.Table(args.table)

    items = scan_delivered_items(table)
    mode = "EXECUTE" if args.execute else "DRY-RUN"
    print(f"[{mode}] Found {len(items)} DELIVERED item(s) in {args.table} ({REGION}):")

    deleted = 0
    for item in items:
        if item.get("status") != "DELIVERED":
            continue
        donation_id = item.get("donationId", "<unknown>")
        label = item.get("title") or item.get("food_type") or "Food donation"
        ts = (
            item.get("delivered_at")
            or item.get("updatedAt")
            or item.get("created_at")
            or item.get("createdAt")
            or "—"
        )
        print(f"  - {donation_id} | {label} | {ts}")
        if args.execute:
            table.delete_item(Key={"donationId": donation_id})
            deleted += 1

    if args.execute:
        print(f"Deleted {deleted} DELIVERED item(s).")
    else:
        print("Dry-run complete. Re-run with --execute to delete these items.")


if __name__ == "__main__":
    main()
