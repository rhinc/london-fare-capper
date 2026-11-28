import json
import os
from decimal import Decimal, ROUND_DOWN
from pathlib import Path
from flask import Flask, jsonify, request, send_from_directory
import requests

BASE_DIR = Path(__file__).resolve().parent
DIST_DIR = BASE_DIR.parent / "dist"
app = Flask(__name__, static_folder=str(DIST_DIR), static_url_path="")
STATIONS_PATH = BASE_DIR / "stations.json"
CAPS_PATH = BASE_DIR / "caps.json"
concessions = {
    'Adult': 'Adult',
    '18+ Student / Apprentice': 'Apprentice',
    'Railcards and Gold Cards': 'Railcard',
    '16+ Zip': 'Age16to18',
    '11-15 Zip': 'Age11to15',
    '5-10 Zip': 'Age5to10',
    'Disabled Persons Railcard': 'DisabledPersonsRailcard',
    'Jobcentre Plus': 'JobcentrePlus'
}


def load_stations():
    with STATIONS_PATH.open() as file:
        return json.load(file)


@app.get("/stations.json")
def stations_file():
    return send_from_directory(STATIONS_PATH.parent, STATIONS_PATH.name)


@app.get("/caps.json")
def caps_file():
    return send_from_directory(CAPS_PATH.parent, CAPS_PATH.name)


def discounted_cost(cost, concession_name, fare_time):
    if cost is None:
        return cost
    amount = Decimal(str(cost)) * fare_multiplier(concession_name, fare_time)
    five_pence = Decimal("0.05")
    rounded_down = (amount / five_pence).to_integral_value(rounding=ROUND_DOWN) * five_pence
    return format(rounded_down, ".2f")


def fare_period_order(fare_time):
    normalized = " ".join(str(fare_time).lower().replace("-", " ").split())
    return {"peak": 0, "off peak": 1}.get(normalized, 2)


def extract_fares(payload):
    if not isinstance(payload, list) or not payload:
        return None
    routes = []
    for section in payload:
        for row in section.get("rows", []):
            fares = []
            for ticket in row.get("ticketsAvailable", []):
                ticket_type = ticket.get("ticketType", {}).get("description", "")
                if "cash" in ticket_type.lower() or "pay as you go" not in ticket_type.lower():
                    continue
                ticket_time = ticket.get("ticketTime", {})
                message = ticket_time.get("description") or ticket_time.get("type") or "Pay as you go"
                fare_time = ticket_time.get("type", message)
                fares.append({
                    "time": fare_time,
                    "message": message,
                    "cost": ticket.get("cost"),
                })
            fares.sort(key=lambda fare: fare_period_order(fare["time"]))
            if fares:
                routes.append({
                    "name": row.get("displayName") or section.get("header") or "Fare option",
                    "description": row.get("routeDescription") or "",
                    "fares": fares,
                })

    if not routes:
        return None
    first_section = payload[0]
    return {
        "from": first_section.get("journey", {}).get("fromStation", {}).get("commonName"),
        "to": first_section.get("journey", {}).get("toStation", {}).get("commonName"),
        "routes": routes,
    }


def station_modes(station):
    return set(station.get("mode") or station.get("modes") or "")


def ordered_station_pairs(starts, ends):
    pairs = []
    for start_index, start in enumerate(starts):
        for end_index, end in enumerate(ends):
            shared_modes = station_modes(start) & station_modes(end)
            exact_modes = station_modes(start) == station_modes(end)
            pairs.append((
                not shared_modes,
                not exact_modes,
                -len(shared_modes),
                start_index,
                end_index,
                start,
                end,
            ))

    pairs.sort(key=lambda pair: pair[:5])
    return [(pair[5], pair[6]) for pair in pairs]


@app.post("/api/fares")
def fares():
    body = request.get_json(silent=True) or {}
    data = load_stations()
    start_name, end_name = body.get("start"), body.get("end")
    concession_name = body.get("concession")
    if start_name not in data or end_name not in data or start_name == end_name:
        return jsonify({"error": "Choose two different stations."}), 400

    for start, end in ordered_station_pairs(data[start_name], data[end_name]):
            try:
                passengerType = concessions[concession_name]
                response = requests.get(
                    f"https://api.tfl.gov.uk/Stoppoint/{start['naptanId']}/FareTo/{end['naptanId']}?passengerType={passengerType}",
                    timeout=15,
                )
                if not response.ok:
                    continue
                result = extract_fares(response.json())
                if result:
                    result["from"] = start_name
                    result["to"] = end_name
                    return jsonify(result)
            except (requests.RequestException, ValueError, KeyError):
                continue
    return jsonify({"error": "TfL did not return a Pay as You Go fare for this journey. This may be resolved by trying an alternative station."}), 502


@app.get("/")
def index():
    return app.send_static_file("index.html")


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5050))
    debug = os.environ.get("FLASK_DEBUG") == "1"
    app.run(host="0.0.0.0", port=port, debug=debug)
