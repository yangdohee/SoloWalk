function setupGuardianReport() {
  const actions = document.getElementById("guardian-actions");
  const button = document.getElementById("open-report");
  const dialog = document.getElementById("guardian-report");
  const clothing = document.getElementById("report-clothing");

  let reportPosition = null;

  actions.hidden = false;

  function renderReport() {
    if (!reportPosition) {
      return;
    }

    let profile = {};
    try {
      profile = JSON.parse(localStorage.getItem("solowalk.guardianProfile")) || {};
    } catch {
      // 저장된 프로필을 읽을 수 없으면 미등록으로 표시한다.
    }

    const { lat, lng, received_at } = reportPosition;
    const receivedTime = Number.isFinite(received_at)
      ? new Date(received_at * 1000).toLocaleString("ko-KR")
      : "수신 시각 미확인";

    document.getElementById("report-location").textContent =
      `마지막 확인 위치: 위도 ${lat.toFixed(6)}, 경도 ${lng.toFixed(6)} · ${receivedTime}`;

    const age = profile.age ? `만 ${profile.age}세` : "나이 미등록";
    document.getElementById("report-person").textContent =
      `이름·나이: ${profile.name || "성함 미등록"} · ${age}`;

    const details = [
      clothing.value.trim() || "오늘 옷차림 미확인",
      profile.features,
      profile.health
    ].filter(Boolean);

    document.getElementById("report-description").textContent =
      `옷차림·특징: ${details.join(" · ")}`;
  }

  button.addEventListener("click", () => {
    renderReport();
    dialog.showModal();
  });

  clothing.addEventListener("input", renderReport);

  return function updateReportPosition(position) {
    reportPosition = position;
    button.hidden = position?.status !== "경로 이탈";

    if (!position) {
      clothing.value = "";
    }

    if (dialog.open && position) {
      renderReport();
    }
  };
}
{
  const reportDialog = document.getElementById("guardian-report");
  const copyButton = document.getElementById("copy-report");
  const copyStatus = document.getElementById("copy-report-status");

  copyButton.addEventListener("click", async () => {
    const reportDetails = [
      "report-location",
      "report-person",
      "report-description"
    ].map((id) => document.getElementById(id).textContent.trim());

    if (reportDetails.some((detail) => !detail)) {
      copyStatus.textContent = "신고 정보가 표시된 뒤 다시 눌러 주세요.";
      return;
    }

    const isDemo = document.body.classList.contains("demo-walk-page");
    const reportText = [
      ...(isDemo ? ["[시연용 예시입니다. 실제 신고에 사용하지 마세요!]"] : []),
      "상황: 혼자 이동 중인 어르신이 길을 잃은 것 같아요.",
      ...reportDetails
    ].join("\n");

    try {
      await navigator.clipboard.writeText(reportText);
      copyStatus.textContent = "복사 완료!  112 신고 문자에 붙여넣으세요";
    } catch {
      copyStatus.textContent =
        "자동 복사를 할 수 없어요. 위 신고 정보를 선택해서 복사해 주세요.";
    }
  });

  reportDialog.addEventListener("close", () => {
    copyStatus.textContent = "";
  });
}