import json
import logging
import os
import re

import boto3
from botocore.config import Config

logger = logging.getLogger()

BEDROCK = boto3.client('bedrock-runtime', config=Config(retries={'max_attempts': 5, 'mode': 'adaptive'}))
MODEL_ID = os.environ.get('CHEF_BOT_MODEL_ID', 'apac.amazon.nova-lite-v1:0')

FOOD_CATEGORIES = {
    'hot_cooked': 'hot cooked meals such as rice, curries, biryani and gravies',
    'sweets_dairy': 'sweets and dairy items such as milk sweets, rabri, paneer and cream-based desserts',
    'packaged_groceries': 'packaged groceries such as sealed grains, atta, canned and boxed goods',
}

TONES = {
    'quick': 'one concise, practical sentence-per-tip answer',
    'detailed': 'a detailed step-by-step checklist of 4 to 6 short, concrete steps',
}

INTENTS = (
    {
        'keywords': (
            'chicken', 'meat', 'mutton', 'fish', 'prawn', 'shrimp', 'egg', 'eggs',
            'keema', 'mince', 'nonveg', 'non-veg',
        ),
        'tip': (
            'Chicken, fish and egg dishes spoil fastest: cook them fully, cool them in shallow '
            'covered containers within 2 hours, keep them below 5C on ice in sealed leak-proof '
            'packs, and hand them off first.'
        ),
        'waste': (
            'Count meat portions before cooking and scale the next cook to confirmed headcounts; '
            'cooked chicken from the day before can be shredded into sandwiches or fillings the '
            'same day instead of being thrown out.'
        ),
        'first': (
            'Cook the dish fully, then cool it in shallow covered containers under 5cm and '
            'refrigerate below 5C within 2 hours.'
        ),
        'noun': 'sealed meal-size packs',
        'last': (
            'Load the meat packs last, deliver them first, and confirm the handoff with a photo '
            'or message.'
        ),
    },
    {
        'keywords': (
            'dal', 'daal', 'rice', 'chawal', 'pulao', 'biryani', 'khichdi', 'curry', 'curries',
            'gravy', 'gravies', 'sabzi', 'sambar', 'rasam', 'upma', 'poha',
        ),
        'tip': (
            'Dal, rice and gravies hold heat and moisture: cool them in shallow covered '
            'containers under 5cm deep, refrigerate within 2 hours of cooking, and reheat to a '
            'rolling boil before serving.'
        ),
        'waste': (
            'Cook rice and dal to the volunteer headcount rather than the pot size, and fold '
            'yesterday\'s cooked staples into new dishes the same evening instead of discarding '
            'them.'
        ),
        'first': (
            'Cool dal and rice in shallow covered containers under 5cm and refrigerate below 5C '
            'within 2 hours of cooking.'
        ),
        'noun': 'labelled meal-size boxes',
        'last': (
            'Reheat to a rolling boil at the pickup point and serve within the safe window shown '
            'on the donation.'
        ),
    },
    {
        'keywords': (
            'sweet', 'sweets', 'mithai', 'gulab', 'jamun', 'rabri', 'rasgulla', 'kheer', 'halwa',
            'cake', 'pudding', 'dessert', 'desserts', 'paneer', 'cream', 'dairy',
        ),
        'tip': (
            'Milk-based sweets like gulab jamun, rabri and paneer need the coldest chain: hold '
            'them below 10C on ice packs in a closed cooler, never mix fresh-cream trays with '
            'long-travel ones, and discard anything left above 10C for more than 2 hours.'
        ),
        'waste': (
            'Track sweets by tray and hand out the fastest-spoling trays first; day-old mithai '
            'can be crumbled into halwa or kheer bases the same evening rather than wasted.'
        ),
        'first': (
            'Pack the sweets in a closed cooler on ice packs and keep everything below 10C.'
        ),
        'noun': 'sealed trays',
        'last': (
            'Deliver within 2 hours, refrigerate on arrival, and thaw any frozen items in the '
            'fridge rather than on the counter.'
        ),
    },
    {
        'keywords': ('buffet', 'party', 'event', 'crowd', 'guest', 'guests', 'function', 'catering'),
        'tip': (
            'For buffets and party service, keep hot dishes above 60C in chafing dishes or '
            'insulated urns and cold dishes below 5C, and refill in small batches so no tray '
            'sits in the danger zone.'
        ),
        'waste': (
            'Plan buffet quantities against confirmed guest headcounts, serve family-style, and '
            'pack untouched food for takeaway the same evening so surplus leaves packed instead '
            'of discarded.'
        ),
        'first': (
            'Set out hot dishes above 60C and cold dishes below 5C, refreshing in small batches '
            'through service.'
        ),
        'noun': 'chafing-dish batches',
        'last': (
            'Pack untouched food for takeaway when service ends and log what was left for the '
            'next drive.'
        ),
    },
    {
        'keywords': ('reheat', 'reheating', 'warm', 'warming', 'microwave'),
        'tip': (
            'Reheat leftovers only once, to at least 75C and steaming all the way through, in '
            'shallow covered containers, and never reheat food that already spent more than 2 '
            'hours in the danger zone.'
        ),
        'waste': (
            'Reheat only what will be eaten at the next meal and keep the rest chilled; freeze '
            'food in single-meal packs so nothing is thawed, wasted and thawed again.'
        ),
        'first': (
            'Reheat in shallow covered containers, stirring halfway so the dish heats evenly.'
        ),
        'noun': 'single-meal covered containers',
        'last': (
            'Serve immediately and discard anything that was left out for more than 2 hours.'
        ),
    },
    {
        'keywords': (
            'transport', 'transporting', 'travel', 'pickup', 'deliver', 'delivery', 'delivering',
            'commute', 'vehicle', 'car', 'bike', 'scooter', 'truck', 'auto',
        ),
        'tip': (
            'For the pickup leg, share the GPS pin only after the claim is confirmed, pre-chill '
            'or pre-heat the vehicle, and keep boxes insulated and upright so the temperature '
            'chain is not broken in transit.'
        ),
        'waste': (
            'Cluster nearby pickups into a single run so food travels fresh with fewer trips, and '
            'return untouched surplus to the donor the same day instead of storing it a second '
            'night.'
        ),
        'first': (
            'Confirm the claim, then share the pickup pin and contact number with the volunteer.'
        ),
        'noun': 'upright insulated boxes',
        'last': (
            'Take the shortest route, hand off quickly, and confirm delivery with a photo or '
            'message.'
        ),
    },
    {
        'keywords': (
            'waste', 'wastage', 'zero waste', 'leftover', 'leftovers', 'discard', 'surplus',
            'thrown',
        ),
        'tip': (
            'To cut food waste, plan quantities against the expected headcount, cook or buy only '
            'what will be served, and pack unserved food in sealed takeaway containers the same '
            'evening.'
        ),
        'waste': (
            'Keep a simple surplus log each drive: what was posted, claimed and left, and use it '
            'to scale the next quantity, routing near-expiry stock to community kitchens before '
            'its date passes.'
        ),
        'first': (
            'Count guests or volunteers before cooking and scale the quantities to match.'
        ),
        'noun': 'takeaway packs',
        'last': (
            'Log what was leftover and fold it into the next drive\'s plan so nothing is '
            'discarded.'
        ),
    },
    {
        'keywords': (
            'fridge', 'refrigerator', 'freezer', 'storage', 'store', 'storing', 'cool',
            'chilling', 'chill', 'ice', 'refrigerate', 'refrigeration',
        ),
        'tip': (
            'At the receiving end, chill perishables in the coldest part of the fridge below 5C, '
            'label every container with its cook time, and use everything within the safe window '
            'shown on the donation.'
        ),
        'waste': (
            'Store donations first-in, first-out by cook time so the oldest food is used first, '
            'and freeze portion-sized packs the same day if they cannot be used within their safe '
            'window.'
        ),
        'first': (
            'Chill perishables in the coldest part of the fridge below 5C within 2 hours of '
            'arrival.'
        ),
        'noun': 'date-stamped containers',
        'last': (
            'Use the oldest food first and freeze portion-sized packs the same day if they cannot '
            'be used in time.'
        ),
    },
)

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
        result['source'] = 'bedrock'
    except Exception:
        logger.exception('ChefBot Bedrock invocation failed (model=%s); serving tailored fallback', MODEL_ID)
        result = _fallback(ctx, question)
        result['source'] = 'fallback'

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


def _match_topics(question):
    text = (question or '').lower()
    matched = []
    for keywords, tip in QUESTION_TOPICS:
        if any(re.search(r'\b' + re.escape(keyword) + r'\b', text) for keyword in keywords):
            matched.append(tip)
    return matched


def _fallback_checklist(food_type, portions, temp_c, topics=()):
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
    steps.extend(topics[:3])
    return steps[:8]


def _fallback(ctx, question):
    topics = _match_topics(question)
    result = {
        'safety_tip': _category_safety_tip(ctx['food_type'], ctx['portions'], ctx['temp_c']),
        'zero_waste_idea': _category_waste_idea(ctx['food_type']),
    }
    if topics:
        result['safety_tip'] += ' ' + ' '.join(topics[:2])
    if ctx['tone'] == 'detailed':
        result['checklist'] = _fallback_checklist(
            ctx['food_type'], ctx['portions'], ctx['temp_c'], topics
        )
    return result