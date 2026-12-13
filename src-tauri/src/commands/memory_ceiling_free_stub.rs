// Live per-client RAM monitoring & OS-level working-set ceiling.
// Reads `Optimization.MemoryCeilingMb` (0 = monitor only; >0 = trim unused
// working-set pages via K32EmptyWorkingSet when a tracked client exceeds it).

static MEMORY_VIEWS: std::sync::LazyLock<
    std::sync::Mutex<std::collections::HashMap<i64, ClientMemoryView>>,
> = std::sync::LazyLock::new(|| std::sync::Mutex::new(std::collections::HashMap::new()));

static LAST_TRIM_BY_PID: std::sync::LazyLock<
    std::sync::Mutex<std::collections::HashMap<u32, i64>>,
> = std::sync::LazyLock::new(|| std::sync::Mutex::new(std::collections::HashMap::new()));

const MEMORY_TRIM_COOLDOWN_MS: i64 = 15_000;

pub(crate) fn client_memory_of(user_id: i64) -> Option<ClientMemoryView> {
    MEMORY_VIEWS.lock().ok()?.get(&user_id).cloned()
}

#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
pub(crate) fn client_memory_was_trimmed(user_id: i64) -> bool {
    MEMORY_VIEWS
        .lock()
        .ok()
        .and_then(|m| m.get(&user_id).and_then(|v| v.trimmed_at_ms))
        .is_some()
}

#[cfg(target_os = "windows")]
pub(crate) async fn memory_ceiling_tick(app: &tauri::AppHandle) {
    let tracked = platform::windows::tracker().get_all();
    if tracked.is_empty() {
        if let Ok(mut map) = MEMORY_VIEWS.lock() {
            if !map.is_empty() {
                map.clear();
            }
        }
        if let Ok(mut map) = LAST_TRIM_BY_PID.lock() {
            if !map.is_empty() {
                map.clear();
            }
        }
        return;
    }

    let settings = app.state::<SettingsStore>();
    let ceiling_mb: u64 = settings
        .get_string("Optimization", "MemoryCeilingMb")
        .trim()
        .parse()
        .unwrap_or(0);
    let limit_mb = (ceiling_mb > 0).then_some(ceiling_mb);
    let now_ms = chrono::Utc::now().timestamp_millis();

    let mut next_views = std::collections::HashMap::with_capacity(tracked.len());
    let mut alive_pids = std::collections::HashSet::with_capacity(tracked.len());

    for proc in tracked {
        alive_pids.insert(proc.pid);
        let mem_mb = platform::windows::process_memory_detail_mb(proc.pid).map(|(ws, _)| ws);
        let over = match (mem_mb, limit_mb) {
            (Some(m), Some(lim)) => m > lim,
            _ => false,
        };

        let mut trimmed_at_ms = LAST_TRIM_BY_PID
            .lock()
            .ok()
            .and_then(|m| m.get(&proc.pid).copied());

        if over {
            let cooldown_elapsed = trimmed_at_ms
                .map(|t| now_ms.saturating_sub(t) >= MEMORY_TRIM_COOLDOWN_MS)
                .unwrap_or(true);
            if cooldown_elapsed && platform::windows::trim_working_set(proc.pid) {
                trimmed_at_ms = Some(now_ms);
                if let Ok(mut map) = LAST_TRIM_BY_PID.lock() {
                    map.insert(proc.pid, now_ms);
                }
            }
        }

        next_views.insert(
            proc.user_id,
            ClientMemoryView {
                memory_mb: mem_mb,
                limit_mb,
                over,
                trimmed_at_ms,
            },
        );
    }

    if let Ok(mut map) = MEMORY_VIEWS.lock() {
        *map = next_views;
    }
    if let Ok(mut map) = LAST_TRIM_BY_PID.lock() {
        map.retain(|pid, _| alive_pids.contains(pid));
    }
}
