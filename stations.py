import json
import requests
from pathlib import Path

lines = [
	"bakerloo",
	"central",
	"circle",
	"district",
	"hammersmith-city",
	"jubilee",
	"metropolitan",
	"northern",
	"piccadilly",
	"victoria",
	"waterloo-city",
	"dlr",
	"liberty",
	"lioness",
	"mildmay",
	"suffragette",
	"weaver",
	"windrush",
	"elizabeth"
]

underground = ["bakerloo","central","circle","district","hammersmith-city","jubilee","metropolitan","northern","piccadilly","victoria","waterloo-city"]

def format_name(name):
	name = name.replace(" (London)","")
	name = name.replace(" Underground Station","")
	name = name.replace(" DLR Station","")
	if not "Heathrow" in name:
		name = name.replace(" Rail Station","")
	name = name.replace("-Underground","")
	if "London" in name:
		if not ("City Airport" in name or "Bridge" in name or "Paddington" in name or "Liverpool Street" in name):
			name = name.replace("London ", "")
	return name

def format_zone(zone):
    if isinstance(zone, str):
        return zone.replace("+", "/")
    return "C" 


def station_data():
	stations = {}
	station_names = {}
	for line in lines:
		response = requests.get('https://api.tfl.gov.uk/Line/'+line+'/StopPoints')
		records = response.json()

		for record in records:
			name = format_name(record.get("commonName"))
			hub_id = record.get("stationNaptan") or record.get("naptanId")
			zone = next((item["value"] for item in record.get("additionalProperties", []) if item.get("key") == "Zone"), None)
			zone = format_zone(zone)
			mode = "T" if line in underground else "D" if line == "dlr" else "E" if line == "elizabeth" else "O"
			
			if name not in stations:
				stations[name] = [{"naptanId": hub_id, "zone": zone, "modes": mode}]
			else:
				# Check if this specific physical hub/gateline is already tracked
				existing_hub = next((item for item in stations[name] if item["naptanId"] == hub_id), None)
				
				if existing_hub:
					# Same gateline/hub: append the mode character if it's missing
					if mode not in existing_hub["modes"]:
						existing_hub["modes"] += mode
				else:
					# Separate gateline/hub: add a new dictionary object to the list
					stations[name].append({"naptanId": hub_id, "zone": zone, "modes": mode})

	with open("stations.json","w") as f:
		json.dump(stations,f)

station_data()