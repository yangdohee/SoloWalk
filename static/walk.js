function setupWalkReplay(map, plannedRoute) {
  const button = document.getElementById("replay-walk");
  const status = document.getElementById("walk-status");
  const points = plannedRoute.map(([lat, lng]) => L.latLng(lat, lng));
  const durationMs = 20_000;

  const travelledLine = L.polyline([], {
    color: "#2563eb",
    weight: 6,
    lineCap: "round",
    lineJoin: "round",
    interactive: false
  }).addTo(map);

  const currentPosition = L.circleMarker(points[0], {
    radius: 8,
    color: "#ffffff",
    weight: 3,
    fillColor: "#2563eb",
    fillOpacity: 1,
    interactive: false
  }).addTo(map);

  const distances = [0];
  for (let index = 1; index < points.length; index++) {
    const segmentLength = map.distance(points[index - 1], points[index]);
    distances.push(distances[index - 1] + segmentLength);
  }

  const totalDistance = distances[distances.length - 1];

  button.addEventListener("click", () => {
    button.disabled = true;
    status.textContent = "이동 중";
    travelledLine.setLatLngs([points[0]]);
    currentPosition.setLatLng(points[0]);

    const startedAt = performance.now();
    let segment = 1;

    //이동 시작부터 현재 위치, 경과 시간 기록 -> flask에 보내서 받은 경로 판정 결과 화면에 표시
    const samples = [];
    let lastSentSecond = 0;

    async function updateWalkStatus(position, elapsedSeconds, arrived = false) {
      samples.push({
        lat: position.lat,
        lng: position.lng,
        elapsed_seconds: elapsedSeconds
      });

      const requestNumber = samples.length;

      try {
        const result = await fetchWalkStatus(samples);

        if (requestNumber === samples.length) {
          const message = arrived ? "병원에 도착했어요." : result.status;
          status.textContent =
            `${message} · 경로에서 ${result.distance_m.toFixed(1)}m`;
        }
      } catch (error) {
        if (requestNumber === samples.length) {
          const message = arrived ? "병원에 도착했어요. · " : "";
          status.textContent = `${message}경로 판정을 불러오지 못했어요.`;
          console.error(error);
        }
      }
    }

    function animate(now) {
      const progress = Math.min((now - startedAt) / durationMs, 1);

      if (progress >= 1) {
        travelledLine.setLatLngs(points);
        currentPosition.setLatLng(points[points.length - 1]);
        //도착 시, 마지막 좌표 보내기
        updateWalkStatus(points[points.length - 1], durationMs / 1000, true)
          .finally(() => {
            button.textContent = "다시 재생";
            button.disabled = false;
          });
        return;

      }

      const distance = totalDistance * progress;
      while (segment < points.length - 1 && distance >= distances[segment]) {
        segment++;
      }

      const start = points[segment - 1];
      const end = points[segment];
      const segmentDistance = distances[segment] - distances[segment - 1];
      const fraction = segmentDistance
        ? (distance - distances[segment - 1]) / segmentDistance
        : 0;

      const position = L.latLng(
        start.lat + (end.lat - start.lat) * fraction,
        start.lng + (end.lng - start.lng) * fraction
      );

      currentPosition.setLatLng(position);
      travelledLine.setLatLngs([...points.slice(0, segment), position]);
      // 지도는 부드럽게 갱신하고, 판정용 좌표는 약 1초에 한 번 보낸다.
      const elapsedSeconds = (now - startedAt) / 1000;
      const elapsedSecond = Math.floor(elapsedSeconds);

      if (elapsedSecond > lastSentSecond) {
        lastSentSecond = elapsedSecond;
        updateWalkStatus(position, elapsedSeconds);
      }
      requestAnimationFrame(animate);
    }
    updateWalkStatus(points[0], 0); //출발 시 첫 좌표 보내기
    requestAnimationFrame(animate);
  });
}