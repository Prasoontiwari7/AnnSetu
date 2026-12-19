import os

import boto3

SES = boto3.client('ses')
SENDER_EMAIL = os.environ.get('SENDER_EMAIL', 'noreply@example.com')


def send_email_safe(recipients, subject, body_text, body_html):
    tos = [str(addr).strip() for addr in (recipients or []) if addr and '@' in str(addr)]
    if not tos:
        return False
    try:
        SES.send_email(
            Source=SENDER_EMAIL,
            Destination={'To': tos},
            Message={
                'Subject': {'Data': subject, 'Charset': 'UTF-8'},
                'Body': {
                    'Text': {'Data': body_text, 'Charset': 'UTF-8'},
                    'Html': {'Data': body_html, 'Charset': 'UTF-8'},
                },
            },
        )
        return True
    except Exception:
        return False


def build_claim_email(title, portions, pickup_location, volunteer_email, donor_email):
    subject = f"AnnSetu: '{title}' has been claimed"
    contact = volunteer_email or 'your volunteer will share details at pickup'
    body_text = (
        f"Good news! Your AnnSetu donation '{title}' has been claimed.\n\n"
        f"Portions: {portions}\n"
        f"Pickup location: {pickup_location}\n"
        f"Volunteer / NGO contact: {contact}\n\n"
        "Please keep the food ready at the pickup location until the volunteer arrives.\n"
        "Thank you for helping reduce festive food waste."
    )
    body_html = (
        "<p>Good news! Your AnnSetu donation <strong>{title}</strong> has been claimed.</p>"
        "<ul>"
        "<li><strong>Portions:</strong> {portions}</li>"
        "<li><strong>Pickup location:</strong> {pickup_location}</li>"
        "<li><strong>Volunteer / NGO contact:</strong> {contact}</li>"
        "</ul>"
        "<p>Please keep the food ready at the pickup location until the volunteer arrives.</p>"
        "<p>Thank you for helping reduce festive food waste.</p>"
    ).format(title=title, portions=portions, pickup_location=pickup_location, contact=contact)
    return subject, body_text, body_html


def build_delivery_email(title, portions, delivered_at, volunteer_email, donor_email):
    subject = f"AnnSetu: '{title}' delivered"
    body_text = (
        f"Your AnnSetu donation '{title}' was marked delivered.\n\n"
        f"Portions: {portions}\n"
        f"Delivered at: {delivered_at}\n"
        f"Delivered by: {volunteer_email or 'your volunteer'}\n\n"
        "Thank you for keeping good food out of the trash and into the right hands."
    )
    body_html = (
        "<p>Your AnnSetu donation <strong>{title}</strong> was marked delivered.</p>"
        "<ul>"
        "<li><strong>Portions:</strong> {portions}</li>"
        "<li><strong>Delivered at:</strong> {delivered_at}</li>"
        "<li><strong>Delivered by:</strong> {volunteer}</li>"
        "</ul>"
        "<p>Thank you for keeping good food out of the trash and into the right hands.</p>"
    ).format(title=title, portions=portions, delivered_at=delivered_at,
             volunteer=volunteer_email or 'your volunteer')
    return subject, body_text, body_html
