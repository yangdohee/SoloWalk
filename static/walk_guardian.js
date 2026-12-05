function setupGuardianWalk(map, walkId, { routeLine, startMarker, destinationMarker }) {
  const status = document.getElementById("walk-status");
  const locationInfo = document.getElementById("guardian-location");
  const updateReportPosition = setupGuardianReport();
  const arrivalButton = document.getElementById("arrival-button");
  const arrivalHomeLabel = document.getElementById("arrival-home-label");
  const reportDialog = document.getElementById("guardian-report");

  arrivalHomeLabel.hidden = false;
  arrivalButton.addEventListener("click", () => window.location.assign("/"));
  let marker = null;

    const deviationLine = L.polyline([], {
    color: "#2563eb",
    weight: 6,
    lineCap: "round",
    lineJoin: "round",
    interactive: false
  }).addTo(map);

  let lastTrailKey = "";
  let displayedWalkId = null;
  let displayedDestinationName = "병원";

document.getElementById("replay-walk").hidden = true;
document.body.classList.add("guardian-walk-page");

const title = document.querySelector("h1");
title.textContent = "SoloWalk";
title.classList.add("site-title");

status.textContent = "이동 시작 전이에요";
locationInfo.textContent = "아직 확인된 위치가 없어요.";
locationInfo.hidden = false;

const url = walkId
  ? `/api/live-walks/${encodeURIComponent(walkId)}/latest`
  : "/api/guardian/current-walk";

  async function refreshPosition() {
    try {
      const response = await fetch(url, { cache: "no-store" });

      if (response.status === 404) {
        status.textContent = "외출을 찾을 수 없어요. 새 외출을 시작해 주세요.";
        delete status.dataset.guardianState;
        locationInfo.textContent = "";
        return;
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const {
        phase,
        position,
        near_destination: nearDestination,
        trail_segments: trailSegments = [],
        walk_id: currentWalkId,
        planned_route: plannedRoute,
        destination_name: destinationName

      } = await response.json();

      if (
        currentWalkId &&
        currentWalkId !== displayedWalkId &&
        Array.isArray(plannedRoute) &&
        plannedRoute.length >= 2
      ) {
        if (reportDialog.open) reportDialog.close();
        updateReportPosition(null);

        if (marker !== null) {
          marker.remove();
          marker = null;
        }

        deviationLine.setLatLngs([]);
        lastTrailKey = "";

        routeLine.setLatLngs(plannedRoute);
        startMarker.setLatLng(plannedRoute[0]);
        destinationMarker.setLatLng(plannedRoute[plannedRoute.length - 1]);
        displayedDestinationName = destinationName ?? "병원";
        const destinationLabel = document.createElement("span");
        destinationLabel.textContent = displayedDestinationName;
        destinationMarker.setTooltipContent(destinationLabel);
        routeLine.addTo(map);
        startMarker.addTo(map);
        destinationMarker.addTo(map);
        
        map.fitBounds(routeLine.getBounds(), {
          padding: [48, 48],
          maxZoom: 18
        });

        displayedWalkId = currentWalkId;
      }

      const arrived = phase === "arrived";
      arrivalButton.hidden = !arrived;

      if (arrived && reportDialog.open) {
        reportDialog.close();
      }

      updateReportPosition(arrived ? null : position);
      const trailKey = JSON.stringify(trailSegments);

      if (trailKey !== lastTrailKey) {
        deviationLine.setLatLngs(trailSegments);
        lastTrailKey = trailKey;
      }

      if (!position) {
        delete status.dataset.guardianState;
        status.textContent =
          phase === "ended" ? "위치 공유 종료" : "이동 시작 전이에요";
        locationInfo.textContent = "아직 확인된 위치가 없어요.";

        if (marker !== null) {
          marker.remove();
          marker = null;
        }
      }

     if (position) {
        const point = [position.lat, position.lng];

        if (marker === null) {
          marker = L.circleMarker(point, {
            radius: 8,
            color: "#ffffff",
            weight: 3,
            fillColor: "#2563eb",
            fillOpacity: 1
          }).addTo(map);
          map.setView(point, 17);
        } else {
          marker.setLatLng(point);
        }

        const lastReceived = new Date(
          position.received_at * 1000
        ).toLocaleTimeString("ko-KR");

        if (arrived) {
          delete status.dataset.guardianState;
          status.textContent = "도착했어요!";
          locationInfo.textContent =
            `지도는 도착 위치예요 · 마지막 수신 ${lastReceived}`;
        } else if (phase === "ended" || phase === "stale") {
          delete status.dataset.guardianState;
          status.textContent =
            phase === "ended" ? "위치 공유 종료" : "위치 업데이트 지연 중";
            locationInfo.textContent =
            phase === "stale" && nearDestination
              ? `마지막 위치는 ${displayedDestinationName} 입구 근처예요 · 도착 미확인 · 마지막 수신 ${lastReceived}`
              : `지도는 마지막 위치예요 · 마지막 수신 ${lastReceived}`;
        } else {
          status.dataset.guardianState = position.status;

          const statusLabels = {
            "정상 이동": "이동 중이에요",
            "경로 확인 중": "경로 확인 중이에요",
            "주의": "경로 이탈 주의",
            "경로 이탈": "경로 이탈 확인"
          };
          status.textContent = statusLabels[position.status] ?? position.status;

          const distanceText = Number.isFinite(position.distance_m)
            ? `예정 경로까지 ${position.distance_m.toFixed(1)}m · `
            : "";

          locationInfo.textContent = `${distanceText}마지막 수신 ${lastReceived}`;
        }
      } // if (position) 끝
    } catch (error) {
      delete status.dataset.guardianState;
      status.textContent = "위치를 불러오지 못했어요. 다시 확인 중이에요.";
      locationInfo.textContent = "";
      console.error(error);
    }

    // 응답 처리가 끝난 뒤 다음 조회를 예약한다.
    setTimeout(refreshPosition, 1500);
  }

  refreshPosition();
}
               