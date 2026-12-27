"""Place a light in feet. Measure x from the west wall and z from the north."""
import argparse
import json
import math


def place(seat, camera, width, depth, side="left", window=None):
    """Use (x, z) pairs. Left means left from behind the camera."""
    def inside(point, gap=0):
        x, z = point
        return gap <= x <= width - gap and gap <= z <= depth - gap

    if not all(math.isfinite(v) and v > 0 for v in (width, depth)):
        raise ValueError("Give a positive room width and depth.")
    if side not in ("left", "right"):
        raise ValueError("Choose left or right.")
    for point in (seat, camera, window):
        if point is not None and not inside(point):
            raise ValueError("Keep all points in the room.")
    sx, sz = seat
    dx, dz = camera[0] - sx, camera[1] - sz
    length = math.hypot(dx, dz)
    if not length or (window is not None and tuple(window) == tuple(seat)):
        raise ValueError("Keep the camera and window away from the seat.")

    def degrees(y, x):
        return math.floor(math.degrees(math.atan2(y, x)) + 0.5)

    def numbers(at, cam=camera):
        cx, cz = (cam[0] - sx) / length, (cam[1] - sz) / length
        x, z = at[0] - sx, at[1] - sz
        across = -x * cz + z * cx
        away = math.hypot(x, z)
        height = 5 if window is not None else 6
        return dict(at=dict(x=at[0], z=at[1]), camera=dict(x=cam[0], z=cam[1]),
                    angle=degrees(abs(across), x * cx + z * cz),
                    side="left" if across >= 0 else "right", distance=away,
                    height=height, tilt=degrees(height - 4, away), fixed=window is not None)

    if window is not None:
        original = numbers(window)
        if not 30 <= original["angle"] <= 65:
            for turn in range(5, 61, 5):
                for t in (turn, -turn):
                    k = math.radians(t)
                    cam = (sx + dx * math.cos(k) - dz * math.sin(k),
                           sz + dx * math.sin(k) + dz * math.cos(k))
                    if inside(cam, 0.5):
                        result = numbers(window, cam)
                        if 35 <= result["angle"] <= 60:
                            return result
        return original

    cx, cz = dx / length, dz / length
    first = 1 if side == "left" else -1
    for sign in (first, -first):
        for away in (4, 3.5, 3, 2.5):
            for angle in (45, 40, 50, 35, 55, 30):
                k = math.radians(sign * angle)
                at = (sx + away * (math.cos(k) * cx - math.sin(k) * cz),
                      sz + away * (math.cos(k) * cz + math.sin(k) * cx))
                if inside(at, 0.5):
                    return numbers(at)

    def clamp(v, limit):
        gap = min(0.3, limit / 2)
        return max(gap, min(limit - gap, v))

    return numbers((clamp(sx + 2 * cx - cz, width), clamp(sz + 2 * cz + cx, depth)))


def sentence(p):
    def location(point):
        return f"{point['x']:.2f} ft from the west wall and {point['z']:.2f} ft from the north wall"

    angle = f"{p['angle']} degrees to the {p['side']} of the camera line"
    if p["fixed"]:
        return f"Set the camera {location(p['camera'])} to use the window {angle}."
    return (f"Put the light {location(p['at'])}, {p['distance']:.2f} ft from the seat, "
            f"{angle}, {p['height']} ft high, tilted down {p['tilt']} degrees toward the eyes.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("seat", "camera", "window"):
        parser.add_argument("--" + key, type=float, nargs=2, metavar=("X", "Z"), required=key != "window")
    parser.add_argument("--room", type=float, nargs=2, metavar=("WIDTH", "DEPTH"), required=True)
    parser.add_argument("--side", choices=["left", "right"], default="left")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()
    try:
        result = place(args.seat, args.camera, *args.room, args.side, args.window)
    except ValueError as error:
        parser.error(str(error))
    print(json.dumps(result) if args.json else sentence(result))
