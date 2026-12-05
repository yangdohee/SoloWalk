function buildWalkDemo(plannedRoute, scenario) {
  if (scenario === "normal") {
    const secondsPerSegment = Math.max(
      1,
      Math.round(20 / (plannedRoute.length - 1))
    );

    return plannedRoute.map((point, index) => ({
      point,
      second: index * secondsPerSegment
    }));
  }

  const start = plannedRoute[0];
  const turn = plannedRoute[1];
  const north = Math.max(...plannedRoute.map(([lat]) => lat));
  const offRoute = [north + 0.0006, turn[1]];

  const steps = [
    { point: start, second: 0 },
    { point: turn, second: 5 },
    { point: offRoute, second: 15 }
  ];

  if (scenario === "return") {
  const remainingRoute = plannedRoute.slice(2);
  const secondsPerSegment = Math.max(
    1,
    Math.round(20 / Math.max(1, remainingRoute.length))
  );

  return [
    ...steps,
    { point: offRoute, second: 23 },
    { point: turn, second: 25 },
    { point: turn, second: 30 },
    ...remainingRoute.map((point, index) => ({
      point,
      second: 30 + (index + 1) * secondsPerSegment
    }))
  ];
}

  return [
    ...steps,
    { point: [north + 0.0007, turn[1] + 0.0001], second: 55 },
    { point: [north + 0.0008, turn[1] + 0.0003], second: 65 },
    { point: [north + 0.0009, turn[1] + 0.0005], second: 75 }
  ];
}

function setupWalkReplay(map, plannedRoute) {
  const controls = document.getElementById("demo-controls");
  const buttons = controls.querySelectorAll("button[data-scenario]");
  const status = document.getElementById("walk-status");
  const locationInfo = document.getElementById("guardian-location");
  const arrivalButton = document.getElementById("arrival-button");
  const arrivalHomeLabel = document.getElementById("arrival-home-label");
  const actions = document.getElementById("guardian-actions");
  const profileLink = actions.querySelector("a");
  const reportButton = document.getElementById("open-report");
  const report = document.getElementById("guardian-report");
  const reportTitle = document.getElementById("report-title");
  const reportClothing = document.getElementById("report-clothing");
  const reportLocation = document.getElementById("report-location");
  const reportPerson = document.getElementById("report-person");
  const reportDescription = document.getElementById("report-description");

  const stepDelayMs = 250;
  const staleDelayMs = 3000;

  const statusLabels = {
    "정상 이동": "이동 중이에요",
    "경로 확인 중": "경로 확인 중이에요",
    "주의": "경로 이탈 주의",
    "경로 이탈": "경로 이탈 확인"
  };

  let latestPosition = null;
  let playing = false;

  document.getElementById("replay-walk").hidden = true;
  document.body.classList.add("guardian-walk-page", "demo-walk-page");
  
  const title = document.querySelector("h1");
  title.textContent = "SoloWalk";
  title.classList.add("site-title");

  controls.closest(".walk-controls").before(controls);
  controls.hidden = false;

  const intro = controls.querySelector("p");
  intro.textContent =
    "보호자님, 가상 상황을 선택해서 미리 체험해보세요!";

  const scenarioMenu = document.createElement("div");
  scenarioMenu.className = "demo-scenario-menu";
  scenarioMenu.append(...buttons);

  controls.prepend(title);
  controls.append(scenarioMenu);

  const scenarioLabels = {
    normal: "정상 이동",
    return: "이탈 후 복귀",
    deviation: "경로 이탈"
  };

  buttons.forEach((button) => {
    button.textContent = scenarioLabels[button.dataset.scenario];
  });

  locationInfo.hidden = false;
  profileLink.hidden = false;
  profileLink.removeAttribute("href");
  profileLink.setAttribute("aria-disabled", "true");
  profileLink.title = "시연에서는 예시 프로필을 사용해요";
  const profileNote = document.createElement("small");
  profileNote.className = "demo-profile-note";
  profileNote.textContent = "시연용 · 편집 불가";
  profileLink.append(profileNote);

  actions.hidden = false;
  reportButton.hidden = true;

  status.textContent = "이동 시작 전이에요";
  locationInfo.textContent = "아직 확인된 가상 위치가 없어요.";
  reportTitle.textContent = "경찰에 전달할 정보 · 시연";
  report.querySelector("p").textContent =
    "가상 이동과 예시 프로필로 신고 정보를 확인하는 화면이에요.";

    arrivalButton.addEventListener("click", () => {
      window.location.assign("/");
    });

  const trail = L.polyline([], {
    color: "#2563eb",
    weight: 6,
    lineCap: "round",
    lineJoin: "round",
    interactive: false
  }).addTo(map);

  const marker = L.circleMarker(plannedRoute[0], {
    radius: 8,
    color: "#ffffff",
    weight: 3,
    fillColor: "#2563eb",
    fillOpacity: 1
  });

  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function formatTime(timestamp) {
    return new Date(timestamp).toLocaleTimeString("ko-KR");
  }

  function updateReport() {
    if (!latestPosition) return;

    const { lat, lng, receivedAt } = latestPosition;
    const clothing = reportClothing.value.trim() || "오늘 옷차림 미확인";

    reportLocation.textContent =
      `마지막 확인 위치: 위도 ${lat.toFixed(6)}, 경도 ${lng.toFixed(6)}` +
      ` · ${formatTime(receivedAt)}`;

    reportPerson.textContent = "성함·나이: 홍길동 · 만 75세";
    reportDescription.textContent =
      `옷차림·특징: ${clothing} · 지팡이 사용 · 오른쪽 다리를 절어요`;
  }

  reportButton.addEventListener("click", () => {
    if (!latestPosition || report.open) return;

    updateReport();
    report.showModal();
  });

  reportClothing.addEventListener("input", updateReport);

  async function playScenario(scenario) {
    if (playing) return;

    playing = true;
    buttons.forEach((button) => { button.disabled = true; });

    try {
      const steps = buildWalkDemo(plannedRoute, scenario);
      const finalSecond = steps[steps.length - 1].second;
      const samples = [];
      let segmentIndex = 1;
      

      if (report.open) report.close();
      arrivalButton.hidden = true;
      arrivalHomeLabel.hidden = true;
      latestPosition = null;
      reportClothing.value = "";
      
      reportButton.hidden = true;
      delete status.dataset.guardianState;
      status.textContent = "가상 이동을 시작해요.";
      locationInfo.textContent = "첫 가상 위치를 확인 중이에요.";
      trail.setLatLngs([]);
      marker.remove();

      map.fitBounds(
        L.latLngBounds([...plannedRoute, ...steps.map(({ point }) => point)]),
        { padding: [48, 48], maxZoom: 18 }
      );

      for (let second = 0; second <= finalSecond; second++) {
        while (
          segmentIndex < steps.length - 1 &&
          second > steps[segmentIndex].second
        ) {
          segmentIndex++;
        }

        const start = steps[segmentIndex - 1];
        const end = steps[segmentIndex];
        const fraction = (second - start.second) / (end.second - start.second);
        const lat = start.point[0] + (end.point[0] - start.point[0]) * fraction;
        const lng = start.point[1] + (end.point[1] - start.point[1]) * fraction;
        const point = [lat, lng];

        samples.push({ lat, lng, elapsed_seconds: second });

        const result = await fetchWalkStatus(samples);
        const currentStatus = result.status;
        const receivedAt = Date.now();

        latestPosition = { lat, lng, receivedAt };
        marker.setLatLng(point);
        if (!map.hasLayer(marker)) marker.addTo(map);

        trail.addLatLng(point);

        const canReport = currentStatus === "경로 이탈";
       
        reportButton.hidden = !canReport;

        status.dataset.guardianState = currentStatus;

        const arrived =
          (scenario === "normal" || scenario === "return") &&
          second === finalSecond &&
          currentStatus === "정상 이동";

        status.textContent = arrived
          ? "도착했어요!"
          : statusLabels[currentStatus] ?? currentStatus;

        if (arrived) {
          arrivalHomeLabel.hidden = false;
          arrivalButton.hidden = false;
        }
        const distance = Number.isFinite(result.distance_m)
          ? `예정 경로까지 ${result.distance_m.toFixed(1)}m · `
          : "";

        locationInfo.textContent =
          `${distance}마지막 가상 위치 수신 ${formatTime(receivedAt)}`;

        if (report.open) updateReport();
        if (second < finalSecond) await wait(stepDelayMs);
      }

      if (scenario === "deviation" && latestPosition) {
        await wait(staleDelayMs);
        delete status.dataset.guardianState;
        status.textContent = "위치 업데이트 지연";
        locationInfo.textContent =
          `지도는 마지막 가상 위치예요 · 마지막 수신 ${formatTime(latestPosition.receivedAt)}`;
      }
    } catch (error) {
      delete status.dataset.guardianState;
      status.textContent = "시연 중 경로 판정을 불러오지 못했어요.";
      locationInfo.textContent = latestPosition
        ? `마지막 가상 위치 수신 ${formatTime(latestPosition.receivedAt)}`
        : "아직 확인된 가상 위치가 없어요.";
      console.error(error);
    } finally {
      playing = false;
      buttons.forEach((button) => { button.disabled = false; });
    }
  }

  buttons.forEach((button) => {
    button.addEventListener("click", () => playScenario(button.dataset.scenario));
  });
}