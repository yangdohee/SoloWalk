function setupLiveWalk(map) {
  const button = document.getElementById("replay-walk");
  const status = document.getElementById("walk-status");
  const arrivalButton = document.getElementById("arrival-button");

  const distanceInfo = document.createElement("p");
  distanceInfo.className = "live-route-distance";
  distanceInfo.hidden = true;
  status.closest(".walk-controls").after(distanceInfo);

  button.textContent = "시작";
  status.textContent = "이동 시작 전이에요";

  button.addEventListener("click", async () => {
    if (!window.isSecureContext || !navigator.geolocation) {
      status.textContent = "위치 기능을 쓰려면 HTTPS 또는 로컬 주소로 열어 주세요.";
      return;
    }

    button.disabled = true;
    status.textContent = "외출을 시작하는 중이에요.";

    let walkId;

    try {
      
      const routeId = new URLSearchParams(window.location.search).get("route");
      const startUrl = routeId === null
        ? "/api/live-walks"
        : `/api/live-walks?route=${encodeURIComponent(routeId)}`;

      const response = await fetch(startUrl, {
        method: "POST",
        signal: AbortSignal.timeout(10000)
      });


      if (!response.ok) {
        throw new Error(`외출 시작 요청 실패 (${response.status})`);
      }

      const walk = await response.json();
      walkId = walk.walk_id;
    } catch (error) {
      status.textContent = `외출을 시작하지 못했어요. ${error.message}`;
      button.disabled = false;
      return;
    }

    const travelledLine = L.polyline([], {
      color: "#2563eb",
      weight: 6,
      lineCap: "round",
      lineJoin: "round",
      interactive: false
    }).addTo(map);

    let firstTimestamp = null;
    let lastTimestamp = -Infinity;
    let marker = null;
    let stopped = false;
    let nextReadTimer;

    function finishArrival() {
      if (stopped) return;

      stopped = true;
      clearTimeout(nextReadTimer);
      arrivalButton.hidden = true;
      distanceInfo.hidden = true;
      button.textContent = "위치 공유 종료";
      const destinationName = document.getElementById("map").dataset.destinationName;
      status.textContent = `${destinationName}에 도착했어요.`;

      setTimeout(() => window.location.replace("/"), 1500);
    }

    arrivalButton.onclick = async () => {
      if (stopped || arrivalButton.hidden || arrivalButton.disabled) return;

      arrivalButton.disabled = true;

      try {
        const response = await fetch(`/api/live-walks/${walkId}/arrive`, {
          method: "POST",
          signal: AbortSignal.timeout(10000)
        });

        if (!response.ok) {
          const result = await response.json();
          if (response.status === 409 || response.status === 410) {
            arrivalButton.hidden = true;
          }
          throw new Error(result.error || "다시 시도해 주세요.");
        }

        finishArrival();

      } catch (error) {
        if (!stopped) {
          status.textContent = `도착을 확인하지 못했어요. ${error.message}`;
        }
      } finally {
        arrivalButton.disabled = false;
      }
    };

    async function handlePosition({ coords, timestamp }) {
      //console.log("[위치 확인]", { timestamp, lastTimestamp });
      // 위도·경도가 같아도 측정 시각이 더 새로우면 처리한다.
      if (timestamp <= lastTimestamp) {
        return;
      }

      lastTimestamp = timestamp;
      const point = [coords.latitude, coords.longitude];

      if (marker === null) {
        firstTimestamp = timestamp;
        marker = L.circleMarker(point, {
          radius: 8,
          color: "#fff",
          weight: 3,
          fillColor: "#2563eb",
          fillOpacity: 1
        }).addTo(map);
        map.setView(point, 17);
      }

      marker.setLatLng(point);
      travelledLine.addLatLng(point);

      const response = await fetch(`/api/live-walks/${walkId}/position`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(10000),
        body: JSON.stringify({
          lat: coords.latitude,
          lng: coords.longitude,
          elapsed_seconds: (timestamp - firstTimestamp) / 1000
        })
      });

      if (stopped || arrivalButton.disabled) return;
      if (response.status === 410) {
        stopped = true;
        distanceInfo.hidden = true;
        marker.remove();
        travelledLine.remove();
        status.textContent = "위치 공유 시간이 끝났어요.";
        button.textContent = "새 외출 시작";
        document.body.classList.remove("live-sharing");
        button.disabled = false;
        return;
      }

      if (!response.ok) {
        throw new Error(`위치 전송 실패 (${response.status})`);
      }

      const result = await response.json();

      if (stopped || arrivalButton.disabled) return;

      if (result.phase === "arrived") {
        finishArrival();
        return;
      }

      if (!stopped) {
        arrivalButton.hidden = !result.arrival_available;
        button.textContent = "위치 공유 중";
        document.body.classList.add("live-sharing");

        status.textContent = "이동하는 중이에요";
        distanceInfo.textContent = `예정 경로까지 ${result.distance_m.toFixed(1)}m`;
        distanceInfo.hidden = false;
      }
    }

    function scheduleNextRead() {
      if (!stopped) {
        nextReadTimer = setTimeout(readPosition, 5000);
      }
    }

    function readPosition() {
      if (stopped) {
        return;
      }

      navigator.geolocation.getCurrentPosition(
        async (position) => {
          if (stopped) {
            return;
          }

          try {
            await handlePosition(position);
          } catch (error) {
            if (!stopped) {
              status.textContent = `위치 전송에 문제가 생겼어요. ${error.message}`;
            }
          } finally {
            scheduleNextRead();
          }
        },
        (error) => {
          if (stopped) {
            return;
          }

          status.textContent = `위치를 받지 못했어요. ${error.message}`;

          if (error.code === 1) {
            stopped = true;
            distanceInfo.hidden = true;
            document.body.classList.remove("live-sharing");
            travelledLine.remove();
            button.disabled = false;
            return;
          }

          scheduleNextRead();
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
      );
    }

    window.addEventListener("pagehide", () => {
      stopped = true;
      clearTimeout(nextReadTimer);
    }, { once: true });

    status.textContent = "현재 위치를 확인하는 중이에요.";
    readPosition();
  });
}