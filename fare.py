import json
import requests
from dotenv import load_dotenv
import os

load_dotenv()

with open ("stations.json","r") as f:
    stations = json.load(f)

start_name = "Neasden"
end_name = "Stratford"

start = stations[start_name][0]["naptanId"]
end = stations[end_name][0]["naptanId"]

# response = requests.get('https://api.tfl.gov.uk/Stoppoint/'+start+'/FareTo/'+end)
url = "https://api.tfl.gov.uk/Fares/FindFares"
params = {
    "from": "940GZZLUNDN",
    "to": "940GZZLUSTD",
    "passengerType": "Adult",  # Optional: Adult, Child, Zip1115, etc.
    "app_key": os.getenv("TFL_API_KEY"),  # Optional for low-rate testing, required for production
}

response = requests.get(url, params=params)
data = response.json()
print(data)

# 1. Access the first element of the list
fares_section = data[0]

# 2. Extract Journey Details
journey = fares_section["journey"]
from_station = journey["fromStation"]["commonName"]
to_station = journey["toStation"]["commonName"]

print(f"Journey: {from_station} to {to_station}\n")
print("Available Tickets:")
print("-" * 30)

# 3. Loop through the rows to get ticket data
for row in fares_section["rows"]:
    tickets = row["ticketsAvailable"]
    for ticket in tickets:
        ticket_type = ticket["ticketType"]["description"]
        time_restriction = ticket["ticketTime"]["type"]
        cost = ticket["cost"]

        print(f"- Type: {ticket_type}")
        print(f"  Time: {time_restriction}")
        print(f"  Cost: £{cost}\n")
