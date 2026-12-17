import json
import os
import uuid

import boto3

S3 = boto3.client('s3')
HEADERS = {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*'}


def lambda_handler(event, context):
    filename = (event.get('queryStringParameters') or {}).get('filename') or 'photo.jpg'
    filename = os.path.basename(filename) or 'photo.jpg'
    image_key = f'uploads/{uuid.uuid4()}-{filename}'

    upload_url = S3.generate_presigned_url(
        'put_object',
        Params={'Bucket': os.environ['BUCKET_NAME'], 'Key': image_key},
        ExpiresIn=600)

    return {'statusCode': 200, 'headers': HEADERS,
            'body': json.dumps({'uploadUrl': upload_url, 'imageKey': image_key})}
