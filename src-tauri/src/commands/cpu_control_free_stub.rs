// OS-level per-client CPU cap via Windows Job Objects (`Optimization.CpuCapPercent`).
// 0 = uncapped; 1..=100 = hard CPU rate cap percentage applied per tracked client.

static CPU_VIEWS: std::sync::LazyLock<
    std::sync::Mutex<std::collections::HashMap<i64, ClientCpuView>>,
> = std::sync::LazyLock::new(|| std::sync::Mutex::new(std::collections::HashMap::new()));

static APPLIED_CPU_CAP: std::sync::LazyLock<
    std::sync::Mutex<std::collections::HashMap<u32, u32>>,
> = std::sync::LazyLock::new(|| std::sync::Mutex::new(std::collections::HashMap::new()));

pub(crate) fn client_cpu_of(user_id: i64) -> Option<ClientCpuView> {
    CPU_VIEWS.lock().ok()?.get(&user_id).cloned()
}

#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
pub(crate) fn cpu_control_owns_job(pid: u32) -> bool {
    APPLIED_CPU_CAP
        .lock()
        .ok()
        .map(|m| m.get(&pid).copied().unwrap_or(0) > 0)
        .unwrap_or(false)
}

#[cfg(target_os = "windows")]
pub(crate) async fn cpu_control_tick(app: &tauri::AppHandle) {
    let tracked = platform::windows::tracker().get_all();
    if tracked.is_empty() {
        if let Ok(mut map) = CPU_VIEWS.lock() {
            if !map.is_empty() {
                map.clear();
            }
        }
        if let Ok(mut map) = APPLIED_CPU_CAP.lock() {
            if !map.is_empty() {
                map.clear();
            }
        }
        return;
    }

    let settings = app.state::<SettingsStore>();
    let cap_pct: u32 = settings
        .get_string("Optimization", "CpuCapPercent")
        .trim()
        .parse()
        .unwrap_or(0);
    let desired = if cap_pct == 0 || cap_pct >= 100 { None } else { Some(cap_pct) };
    let mut alive_pids = std::collections::HashSet::with_capacity(tracked.len());
    let mut next_views = std::collections::HashMap::with_capacity(tracked.len());

    for proc in tracked {
        alive_pids.insert(proc.pid);
        let prev = APPLIED_CPU_CAP
            .lock()
            .ok()
            .and_then(|m| m.get(&proc.pid).copied())
            .unwrap_or(0);
        let target_val = desired.unwrap_or(0);

        if prev != target_val {
            match platform::windows::set_job_cpu_cap(proc.pid, desired) {
                Ok(_) => {
                    if let Ok(mut map) = APPLIED_CPU_CAP.lock() {
                        if target_val == 0 {
                            map.remove(&proc.pid);
                        } else {
                            map.insert(proc.pid, target_val);
                        }
                    }
                    if target_val > 0 {
                        next_views.insert(
                            proc.user_id,
                            ClientCpuView { applied: true, pending: false, failed: false },
                        );
                    }
                }
                Err(_) => {
                    next_views.insert(
                        proc.user_id,
                        ClientCpuView { applied: false, pending: false, failed: true },
                    );
                }
            }
        } else if target_val > 0 {
            next_views.insert(
                proc.user_id,
                ClientCpuView { applied: true, pending: false, failed: false },
            );
        }
    }

    if let Ok(mut map) = CPU_VIEWS.lock() {
        *map = next_views;
    }
    if let Ok(mut map) = APPLIED_CPU_CAP.lock() {
        map.retain(|pid, _| alive_pids.contains(pid));
    }
}

#[cfg(target_os = "windows")]
pub(crate) fn release_cpu_control_on_exit(_app: &tauri::AppHandle) {
    if let Ok(mut map) = APPLIED_CPU_CAP.lock() {
        map.clear();
    }
}
