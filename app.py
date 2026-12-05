import json
from math import isfinite
from threading import Lock
from uuid import uuid4
from pathlib import Path
from flask import Flask, jsonify, render_template, request
from route_monitor import RouteMonitor, distance_to_route
from time import monotonic, time
from collections import deque

app = Flask(__name__)
MAX_WALK_SECONDS = 2 * 60 * 60
#MAX_WALK_SECONDS = 90 #테스트용


ARRIVAL_RADIUS_M = 20
ARRIVAL_REQUIRED_SAMPLES = 2

TRAIL_MAX_AGE_SECONDS = 10 * 60
TRAIL_MAX_POINTS = 120 #기록 범위

live_walks = {}
active_walk_id = None
live_walks_lock = Lock()


@app.get("/")
def home():
    return render_template("home.html")

def load_routes():
    routes_path = Path(__file__).resolve().parent / "data" / "routes.json"

    with routes_path.open(encoding="utf-8") as file:
        return json.load(file)


def load_route_entry(route_id):
    return load_routes()[route_id]


def load_route(route_id):
    return load_route_entry(route_id)["coordinates"]


def load_hospital_route():
    return load_route("hospital")

@app.get("/walk/choose")
def choose_walk_route():
    return render_template("choose_route.html", routes=load_routes())

@app.get("/walk")
def walk():
    mode = request.args.get("mode")
    route_id = request.args.get("route", "hospital") if mode == "live" else "hospital"

    try:
        route = load_route_entry(route_id)
    except KeyError:
        if route_id == "hospital":
            raise
        return "등록되지 않은 경로예요.", 404

    return render_template(
        "walk.html",
        planned_route=route["coordinates"],
        destination_name=route["name"],
    )

@app.post("/api/walk/status")
def walk_status():
    samples = request.get_json()
    if not isinstance(samples, list) or not samples:
        return jsonify(error="이동 좌표가 필요해요."), 400

    route = load_hospital_route()
    monitor = RouteMonitor()

    for sample in samples:
        position = (sample["lat"], sample["lng"])
        distance_m = distance_to_route(position, route)
        status = monitor.update(distance_m, sample["elapsed_seconds"])

    return jsonify(distance_m=round(distance_m, 1), status=status)


@app.post("/api/live-walks")
def start_live_walk():
    global active_walk_id
    route_id = request.args.get("route", "hospital")

    try:
        route = load_route_entry(route_id)
    except KeyError:
        if route_id == "hospital":
            raise
        return jsonify(error="등록되지 않은 경로예요."), 404

    walk_id = uuid4().hex
    walk_state = {

        "route": route["coordinates"],
        "destination_name": route["name"],
        "monitor": RouteMonitor(),
        "last_elapsed": -1,
        "near_destination_samples": 0,
        "last_position_at": None,
        "arrived": False,

        "latest_position": None, #외출을 시작했지만 아직 위치가 안 들어옴
        "deviation_trail": deque(maxlen=TRAIL_MAX_POINTS),
        "started_at": monotonic(),
    }

    with live_walks_lock:
        live_walks[walk_id] = walk_state
        active_walk_id = walk_id

    return jsonify(walk_id=walk_id), 201


@app.post("/api/live-walks/<walk_id>/position")
def update_live_position(walk_id):
    sample = request.get_json(silent=True)
    if not isinstance(sample, dict):
        return jsonify(error="위치 데이터가 필요해요."), 400

    lat = sample.get("lat")
    lng = sample.get("lng")
    elapsed = sample.get("elapsed_seconds")

    if not all(
        type(value) in (int, float) and isfinite(value)
        for value in (lat, lng, elapsed)
    ):
        return jsonify(error="좌표와 경과 시간은 숫자여야 해요."), 400

    if not (-90 <= lat <= 90 and -180 <= lng <= 180 and elapsed >= 0):
        return jsonify(error="좌표 또는 경과 시간이 범위를 벗어났어요."), 400

    with live_walks_lock:
        walk_state = live_walks.get(walk_id)
        if walk_state is None:
            return jsonify(error="해당 외출을 찾을 수 없어요."), 404

        if walk_state["arrived"]:
            return jsonify(phase="arrived")
        
        if monotonic() - walk_state["started_at"] >= MAX_WALK_SECONDS:
            return jsonify(error="위치 공유 시간이 끝났어요."), 410


        if elapsed <= walk_state["last_elapsed"]:
            return jsonify(error="이미 처리했거나 이전에 측정한 위치예요."), 409

        received_at = time()
        previous_position = walk_state["latest_position"]
        sample_gap = elapsed - walk_state["last_elapsed"]

        distance_m = distance_to_route((lat, lng), walk_state["route"])
        status = walk_state["monitor"].update(distance_m, elapsed)
        walk_state["last_elapsed"] = elapsed

        trail = walk_state["deviation_trail"]
        recorded_at = monotonic()

        starts_segment = (
            not trail
            or previous_position is None
            or sample_gap > RouteMonitor.MAX_SAMPLE_GAP_SECONDS
            or recorded_at - trail[-1]["recorded_at"]
            > RouteMonitor.MAX_SAMPLE_GAP_SECONDS
        )

        destination = walk_state["route"][-1]
        near_destination = distance_to_route(
            (lat, lng), [destination, destination]
        ) <= ARRIVAL_RADIUS_M

        if starts_segment or not near_destination:
            walk_state["near_destination_samples"] = 0

        if near_destination:
            walk_state["near_destination_samples"] += 1

        walk_state["last_position_at"] = recorded_at
        arrival_available = (
            walk_state["near_destination_samples"] >= ARRIVAL_REQUIRED_SAMPLES
        )

        trail.append({
            "lat": lat,
            "lng": lng,
            "recorded_at": recorded_at,
            "starts_segment": starts_segment,
        })
        
        walk_state["latest_position"] = {
            "lat": lat,
            "lng": lng,
            "distance_m": round(distance_m, 1),
            "status": status,
            "received_at": received_at,
        }

        return jsonify(
        distance_m=round(distance_m, 1),
        status=status,
        arrival_available=arrival_available,
         )


@app.post("/api/live-walks/<walk_id>/arrive")
def confirm_arrival(walk_id):
    with live_walks_lock:
        walk_state = live_walks.get(walk_id)
        if walk_state is None:
            return jsonify(error="해당 외출을 찾을 수 없어요."), 404

        if walk_state["arrived"]:
            return jsonify(phase="arrived")

        now = monotonic()
        if now - walk_state["started_at"] >= MAX_WALK_SECONDS:
            return jsonify(error="위치 공유 시간이 끝났어요."), 410

        last_position_at = walk_state["last_position_at"]
        if (
            walk_state["near_destination_samples"] < ARRIVAL_REQUIRED_SAMPLES
            or last_position_at is None
            or now - last_position_at > RouteMonitor.MAX_SAMPLE_GAP_SECONDS
        ):
            return jsonify(
                error=f'{walk_state["destination_name"]} 근처 위치를 다시 확인해 주세요.'
            ), 409

        walk_state["arrived"] = True
        return jsonify(phase="arrived")
    
@app.get("/api/live-walks/<walk_id>/latest")
def get_latest_live_position(walk_id):
    with live_walks_lock:
        walk_state = live_walks.get(walk_id)
        if walk_state is None:
            return jsonify(error="해당 외출을 찾을 수 없어요."), 404
        latest_position = walk_state["latest_position"]
    return jsonify(position=latest_position)

@app.get("/api/guardian/current-walk")
def get_guardian_current_walk():
    with live_walks_lock:
        walk_state = live_walks.get(active_walk_id)

        if walk_state is None:
            return jsonify(phase="waiting", position=None, trail_segments=[])

        position = walk_state["latest_position"]
        trail = walk_state["deviation_trail"]
        now = monotonic()
        cutoff = now - TRAIL_MAX_AGE_SECONDS

        # 10분보다 오래된 좌표는 앞에서부터 제거한다.
        while (
            not walk_state["arrived"]
            and trail
            and trail[0]["recorded_at"] < cutoff
        ):
            trail.popleft()

        # 위치 수신 공백이 있었던 지점에서는 선을 새로 시작한다.
        trail_segments = []
        for point in trail:
            if not trail_segments or point["starts_segment"]:
                trail_segments.append([])

            trail_segments[-1].append([point["lat"], point["lng"]])

        if walk_state["arrived"]:
            phase = "arrived"
        elif now - walk_state["started_at"] >= MAX_WALK_SECONDS:
            phase = "ended"

        elif position is None:
            phase = "waiting"
        elif time() - position["received_at"] > RouteMonitor.MAX_SAMPLE_GAP_SECONDS:
            phase = "stale"
        else:
            phase = "walking"

        return jsonify(
            phase=phase,
            position=position,
            trail_segments=trail_segments,
            near_destination=walk_state["near_destination_samples"] > 0,
            walk_id=active_walk_id,
            planned_route=walk_state["route"],
            destination_name=walk_state["destination_name"],
        )

@app.get("/guardian/profile")
def guardian_profile():
    return render_template("guardian_profile.html")    
    
if __name__ == "__main__":
    app.run(port=5001)