import json

import boto3
from botocore.config import Config

BEDROCK = boto3.client('bedrock-runtime', config=Config(retries={'max_attempts': 5, 'mode': 'adaptive'}))
MODEL_ID = 'amazon.nova-lite-v1:0'
SYSTEM_PROMPT = (
    'You are ChefBot, the food safety and zero waste assistant for AnnSetu, a festive food '
    'donation network. Respond with only a JSON object with exactly two keys: "safety_tip" '
    '(one practical food safety tip for donating cooked food) and "zero_waste_idea" (one idea '
    'to reduce food waste at festive events). No markdown, no text outside the JSON.'
)
DEFAULT_QUESTION = 'Suggest a food safety tip and a zero waste idea for our next festive donation drive.'
FALLBACK = {
    'safety_tip': ('Keep hot dishes above 60°C and perishables chilled until pickup, and discard '
                   'anything left in the temperature danger zone for more than 2 hours.'),
    'zero_waste_idea': ('Confirm volunteer headcounts before cooking, then serve family-style so '
                        'only what will be eaten leaves the kitchen.'),
}
HEADERS = {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*'}


def lambda_handler(event, context):
    try:
        body = json.loads(event.get('body') or '{}')
    except ValueError:
        body = {}
    question = str(body.get('question') or body.get('message') or '').strip() or DEFAULT_QUESTION

    try:
        response = BEDROCK.converse(
            modelId=MODEL_ID,
            system=[{'text': SYSTEM_PROMPT}],
            messages=[{'role': 'user', 'content': [{'text': question}]}],
            inferenceConfig={'maxTokens': 300, 'temperature': 0.7})
        result = _extract_tips(response['output']['message']['content'][0]['text'])
    except Exception:
        result = FALLBACK

    return {'statusCode': 200, 'headers': HEADERS, 'body': json.dumps(result)}


def _extract_tips(text):
    start, end = text.find('{'), text.rfind('}')
    if start < 0 or end <= start:
        raise ValueError('No JSON object in model response')
    result = json.loads(text[start:end + 1])
    if not isinstance(result, dict) or not result.get('safety_tip') or not result.get('zero_waste_idea'):
        raise ValueError('Missing safety_tip or zero_waste_idea')
    return {'safety_tip': str(result['safety_tip']), 'zero_waste_idea': str(result['zero_waste_idea'])}
