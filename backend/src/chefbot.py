import json

import boto3
from botocore.config import Config

BEDROCK = boto3.client('bedrock-runtime', config=Config(retries={'max_attempts': 5, 'mode': 'adaptive'}))
MODEL_ID = 'amazon.nova-lite-v1:0'

FOOD_CATEGORIES = {
    'hot_cooked': 'hot cooked meals such as rice, curries, biryani and gravies',
    'sweets_dairy': 'sweets and dairy items such as milk sweets, rabri, paneer and cream-based desserts',
    'packaged_groceries': 'packaged groceries such as sealed grains, atta, canned and boxed goods',
}

TONES = {
    'quick': 'one concise, practical sentence-per-tip answer',
    'detailed': 'a detailed step-by-step checklist of 4 to 6 short, concrete steps',
}

DEFAULT_QUESTION = (
    'Suggest a food safety tip and a zero waste idea for our next festive donation drive.'
)

HEADERS = {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*'}


def lambda_handler(event, context):
    try:
        body = json.loads(event.get('body') or '{}')
    except ValueError:
        body = {}
    question = str(body.get('question') or body.get('message') or '').strip() or DEFAULT_QUESTION
    ctx = _parse_context(body)

    try:
        response = BEDROCK.converse(
            modelId=MODEL_ID,
            system=[{'text': _system_prompt(ctx)}],
            messages=[{'role': 'user', 'content': [{'text': _user_message(question, ctx)}]}],
            inferenceConfig={'maxTokens': 800, 'temperature': 0.6})
        result = _extract_tips(response['output']['message']['content'][0]['text'], ctx)
    except Exception:
        result = _fallback(ctx)

    return {'statusCode': 200, 'headers': HEADERS, 'body': json.dumps(result)}


def _parse_context(body):
    food_type = body.get('food_type') or body.get('food_category')
    if food_type not in FOOD_CATEGORIES:
        food_type = 'hot_cooked'

    tone = body.get('tone')
    if tone not in TONES:
        tone = 'quick'

    return {
        'food_type': food_type,
        'tone': tone,
        'portions': _to_number(body.get('portions'), 1, 5000),
        'temp_c': _to_number(body.get('ambient_temp_c'), -10, 60),
    }


def _to_number(value, low, high):
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if number < low or number > high:
        return None
    return number


def _system_prompt(ctx):
    detailed = ctx['tone'] == 'detailed'
    checklist_rule = (
        'Because the requested tone is a detailed checklist, also return a "checklist" key: an '
        'array of 4 to 6 short imperative steps (each under 120 characters) covering packing, '
        'temperature control, transport and handoff for this specific donation.'
        if detailed
        else 'Do not include a "checklist" key; keep both answers to one or two sentences each.'
    )
    return (
        'You are ChefBot, the food safety and zero waste assistant for AnnSetu, a festive food '
        'donation network. The donor context is: food category = '
        f'{FOOD_CATEGORIES[ctx["food_type"]]}.'
        + (f' Expected quantity is about {int(ctx["portions"])} portions.' if ctx['portions'] else '')
        + (
            f' Ambient storage temperature is {ctx["temp_c"]:.0f} degrees Celsius.'
            if ctx['temp_c'] is not None
            else ''
        )
        + ' Tailor every answer to this category, quantity and temperature instead of giving '
        'generic advice. If the ambient temperature is above 32C, stress the temperature danger '
        'zone (5C to 60C) and rapid chilling or insulated hot holding. If it is below 10C, note '
        'freezing and thawing safety. Scale packing advice to the stated portion count. '
        'Respond with only a JSON object with exactly two required keys: "safety_tip" (practical '
        'food safety guidance for donating this food) and "zero_waste_idea" (one idea to reduce '
        'food waste at festive events for this food category). ' + checklist_rule + ' No markdown, '
        'no text outside the JSON.'
    )


def _user_message(question, ctx):
    lines = [f'Question: {question}']
    lines.append(f'Food category: {FOOD_CATEGORIES[ctx["food_type"]]}')
    if ctx['portions']:
        lines.append(f'Portions: {int(ctx["portions"])}')
    if ctx['temp_c'] is not None:
        lines.append(f'Ambient temperature: {ctx["temp_c"]:.0f}C')
    lines.append(f'Requested tone: {TONES[ctx["tone"]]}')
    return '\n'.join(lines)


def _extract_tips(text, ctx):
    start, end = text.find('{'), text.rfind('}')
    if start < 0 or end <= start:
        raise ValueError('No JSON object in model response')
    result = json.loads(text[start:end + 1])
    if not isinstance(result, dict) or not result.get('safety_tip') or not result.get('zero_waste_idea'):
        raise ValueError('Missing safety_tip or zero_waste_idea')

    cleaned = {
        'safety_tip': str(result['safety_tip']),
        'zero_waste_idea': str(result['zero_waste_idea']),
    }
    checklist = result.get('checklist')
    if ctx['tone'] == 'detailed' and isinstance(checklist, list):
        steps = [str(step).strip() for step in checklist if str(step).strip()][:8]
        if steps:
            cleaned['checklist'] = steps
    return cleaned


def _temp_guidance(temp_c):
    if temp_c is None:
        return 'Keep food out of the 5C to 60C danger zone and move it quickly from kitchen to pickup.'
    if temp_c > 32:
        return (
            f'At {temp_c:.0f}C ambient heat, cooked food sits in the 5C to 60C danger zone fast: '
            'hold hot dishes above 60C in pre-heated insulated containers, or chill within 2 hours, '
            'and never let any dish cool slowly in the open.'
        )
    if temp_c < 10:
        return (
            f'At {temp_c:.0f}C ambient, freeze-sensitive items like cream sweets and gravy can '
            'partially freeze and separate: pack them in insulated boxes away from direct contact '
            'with ice, and thaw in the fridge, not on the counter, before pickup.'
        )
    return (
        f'At a mild {temp_c:.0f}C ambient, refrigerate or ice-pack perishables within 2 hours of '
        'cooking and keep hot items above 60C until the volunteer arrives.'
    )


def _category_safety_tip(food_type, portions, temp_c):
    base = {
        'hot_cooked': (
            'Pack hot cooked food in leak-proof, shallow containers (no more than 5cm deep) so it '
            'cools and heats evenly, label each container with the cook time, and transport hot '
            'items in pre-heated thermal bags separated from raw or cold items.'
        ),
        'sweets_dairy': (
            'Milk-based sweets and paneer items spoil quickly: keep them below 10C on ice packs in '
            'a closed cooler, avoid mixing fresh cream items with ones that will travel more than '
            'an hour, and discard anything left out above 10C for more than 2 hours.'
        ),
        'packaged_groceries': (
            'Check every seal, package and printed expiry date before donating, reject swollen or '
            'dented cans, and pack sealed items by expiry date with the earliest-dated boxes on '
            'top so volunteers pick them up first.'
        ),
    }[food_type]
    if portions and portions >= 50:
        base += (
            f' For {int(portions)} portions, divide into meal-size batches rather than one large '
            'container so each pickup batch stays hot or cold and portions are easy to count at '
            'handoff.'
        )
    return base + ' ' + _temp_guidance(temp_c)


def _category_waste_idea(food_type):
    return {
        'hot_cooked': (
            'Plan festive menus around volunteer headcounts and serve family-style so only what '
            'will be eaten leaves the kitchen; yesterday\'s rice can become upma, pulao or curries '
            'instead of being thrown out.'
        ),
        'sweets_dairy': (
            'Track dairy sweet inventory by tray and sell or distribute the fastest-spooling '
            'trays first; day-old mithai can be crumbled into halwa or kheer bases the same evening '
            'rather than being wasted.'
        ),
        'packaged_groceries': (
            'Run a first-in-first-out shelf for festive stock and log near-expiry packaged items '
            'weekly so sealed surplus is donated or used in community kitchens before the date '
            'passes, not after.'
        ),
    }[food_type]


def _fallback_checklist(food_type, portions, temp_c):
    hot = food_type == 'hot_cooked'
    dairy = food_type == 'sweets_dairy'
    steps = [
        'Label every container with the dish name, cook time and portion count.',
        (
            'Pre-heal thermal bags and pack hot dishes above 60C; chill dairy items below 10C on ice packs.'
            if hot or dairy
            else 'Sort sealed packages by expiry date, earliest first, and reject any damaged packs.'
        ),
        (
            f'Batch the {int(portions)} portions into meal-size packs so nothing sits in the danger zone during handoff.'
            if portions
            else 'Batch food into meal-size packs so nothing sits in the danger zone during handoff.'
        ),
        _temp_guidance(temp_c),
        'Share the pickup GPS pin and contact number only after an NGO or volunteer claims the donation.',
        'Confirm delivery with a quick photo or message so the donor can log a successful rescue.',
    ]
    return steps


def _fallback(ctx):
    result = {
        'safety_tip': _category_safety_tip(ctx['food_type'], ctx['portions'], ctx['temp_c']),
        'zero_waste_idea': _category_waste_idea(ctx['food_type']),
    }
    if ctx['tone'] == 'detailed':
        result['checklist'] = _fallback_checklist(ctx['food_type'], ctx['portions'], ctx['temp_c'])
    return result