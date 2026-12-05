from math import cos, hypot, radians


def distance_to_route(position, route):
    """현재 위치에서 예정 경로까지의 최단 거리를 미터로 반환한다."""
    current_lat, current_lng = position
    meters_per_degree = 111_195
    longitude_scale = meters_per_degree * cos(radians(current_lat))

    # 짧은 도보 경로를 기준으로, 현재 위치를 (0, 0)으로 놓는다.
    points = [
        (
            (lng - current_lng) * longitude_scale,
            (lat - current_lat) * meters_per_degree,
        )
        for lat, lng in route
    ]

    distances = []
    for (start_x, start_y), (end_x, end_y) in zip(points, points[1:]):
        dx = end_x - start_x
        dy = end_y - start_y
        length_squared = dx * dx + dy * dy

        if length_squared == 0:
            distances.append(hypot(start_x, start_y))
            continue

        # 선분에서 현재 위치와 가장 가까운 지점을 찾는다.
        fraction = -(start_x * dx + start_y * dy) / length_squared
        fraction = max(0, min(1, fraction))
        closest_x = start_x + fraction * dx
        closest_y = start_y + fraction * dy
        distances.append(hypot(closest_x, closest_y))

    return min(distances)

class RouteMonitor:
    """한 번의 외출에서 경로 이탈 상태를 추적한다."""

    MAX_SAMPLE_GAP_SECONDS = 25

    def __init__(self):
        self.last_sample_at = None
        self._reset_alert()

    def _reset_alert(self):
        self.warning_since = None
        self.deviation_since = None
        self.warning_shown_at = None
        self.status = "정상 이동"

    def update(self, distance_m, elapsed_seconds):
        # 위치 측정 사이에 긴 공백이 있으면 이탈 시간을 다시 센다.
        if (
            self.last_sample_at is not None
            and elapsed_seconds - self.last_sample_at > self.MAX_SAMPLE_GAP_SECONDS
        ):
            self._reset_alert()

        self.last_sample_at = elapsed_seconds

        if distance_m < 25:
            self._reset_alert()
            return self.status

        if self.warning_since is None:
            self.warning_since = elapsed_seconds

        if distance_m >= 50:
            if self.deviation_since is None:
                self.deviation_since = elapsed_seconds
        else:
            self.deviation_since = None

        if self.status in ("정상 이동", "경로 확인 중"):
            if elapsed_seconds - self.warning_since >= 8:
                self.status = "주의"
                self.warning_shown_at = elapsed_seconds
            else:
                self.status = "경로 확인 중"

            # 주의로 바뀐 위치에서는 이탈까지 한꺼번에 판정하지 않는다.
            return self.status

        if (
            self.status == "주의"
            and self.deviation_since is not None
            and elapsed_seconds - self.deviation_since >= 15
            and elapsed_seconds - self.warning_shown_at >= 3
        ):
            self.status = "경로 이탈"

        return self.status