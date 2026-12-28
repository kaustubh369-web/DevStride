def completion(tasks):
    total = done = minutes = 0
    for task in tasks:
        if task.details.get("event") or task.status in ("archived", "skipped"):
            continue
        info = task.details
        count = len(info["items"])
        weight = info["weight"]
        total += weight * max(1, count)
        done += weight * (len(info["checked"]) if count else int(task.status == "done"))
        if task.status != "done":
            minutes += task.minutes
    return {
        "percent": round(100 * done / total, 1) if total else None,
        "earned": done,
        "possible": total,
        "remaining": minutes,
    }
