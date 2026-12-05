//좌표와 경과 시간을 py에 보내고 거리와 상태 받아오는 역할
async function fetchWalkStatus(samples) {
  const response = await fetch("/api/walk/status", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(samples)
  });

  if (!response.ok) {
    throw new Error(`서버 응답 오류 (${response.status})`);
  }

  return response.json();
}