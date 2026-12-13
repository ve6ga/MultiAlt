//! Agent Control routes (`/agent/*`): live vision, input, telemetry, logs,
//! window/resource control, and Fishstrap toggling for local AI agents and Python scripts.

use super::gate::check_password;
use super::reply::{Answer, Outcome};
use super::request::{Ctx, ACCOUNT};
use serde::Deserialize;
use serde_json::{json, Value};

#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "snake_case")]
enum AgentInputAction {
    Key {
        key: String,
        #[serde(default = "default_hold_ms")]
        hold_ms: u64,
    },
    Click {
        x_pct: f64,
        y_pct: f64,
        #[serde(default = "default_click_ms")]
        hold_ms: u64,
    },
    Focus,
    Move {
        x: i32,
        y: i32,
        width: i32,
        height: i32,
    },
    TrimMemory,
    CpuCap {
        percent: u32,
    },
    Close,
}

fn default_hold_ms() -> u64 {
    120
}
fn default_click_ms() -> u64 {
    40
}

#[cfg(target_os = "windows")]
fn resolve_running_client(ctx: &Ctx) -> Result<(String, i64, u32), Answer> {
    let name = ctx.params.raw(ACCOUNT).filter(|s| !s.is_empty()).ok_or_else(|| Answer::bad_request("Missing Account parameter"))?;
    let account = ctx.find_account(name)?;
    let pid = crate::platform::windows::tracker()
        .get_pid(account.user_id)
        .ok_or_else(|| Answer::text(axum::http::StatusCode::NOT_FOUND, format!("No running client for {}", account.username)))?;
    Ok((account.username, account.user_id, pid))
}

#[cfg(target_os = "windows")]
pub(super) async fn clients(ctx: Ctx) -> Outcome {
    check_password(&ctx)?;
    let accounts = ctx.state.accounts.get_all().unwrap_or_default();
    let by_id: std::collections::HashMap<i64, String> = accounts
        .into_iter()
        .map(|a| (a.user_id, a.username))
        .collect();

    let tracked = crate::platform::windows::tracker().get_all();
    let mut rows: Vec<Value> = Vec::with_capacity(tracked.len());
    for proc in tracked {
        let username = by_id
            .get(&proc.user_id)
            .cloned()
            .unwrap_or_else(|| proc.user_id.to_string());
        let hwnd = crate::platform::windows::find_main_window(proc.pid);
        let rect = hwnd.and_then(crate::platform::windows::get_window_position);
        let mem = crate::platform::windows::process_memory_detail_mb(proc.pid);
        let io = crate::platform::windows::process_io_counters(proc.pid);

        rows.push(json!({
            "account": username,
            "user_id": proc.user_id,
            "pid": proc.pid,
            "hwnd": hwnd.map(|h| h as usize),
            "window_rect": rect.map(|(x, y, w, h)| json!({"x": x, "y": y, "width": w, "height": h})),
            "memory_mb": mem.map(|(ws, _)| ws),
            "committed_mb": mem.map(|(_, c)| c),
            "io_read_bytes": io.map(|(r, _, _)| r),
            "io_write_bytes": io.map(|(_, w, _)| w),
            "io_other_bytes": io.map(|(_, _, o)| o),
        }));
    }

    let payload = json!({
        "fishstrap_enabled": ctx.state.settings.get_bool("General", "UseFishstrapDirect"),
        "clients": rows,
    });
    Ok(Answer::ok(payload.to_string()))
}

#[cfg(not(target_os = "windows"))]
pub(super) async fn clients(ctx: Ctx) -> Outcome {
    check_password(&ctx)?;
    Ok(Answer::ok(json!({"fishstrap_enabled": false, "clients": []}).to_string()))
}

#[cfg(all(target_os = "windows", feature = "window-snapshot"))]
pub(super) async fn frame(ctx: Ctx) -> Outcome {
    use base64::Engine;

    check_password(&ctx)?;
    let (username, _, pid) = resolve_running_client(&ctx)?;
    let hwnd = crate::platform::windows::find_main_window(pid)
        .ok_or_else(|| Answer::text(axum::http::StatusCode::NOT_FOUND, format!("Window not found for {username} (pid {pid})")))?;

    let (width, height, bgra) = crate::platform::windows::capture_client_bgra(hwnd)
        .map_err(Answer::server_error)?;

    // Convert BGRA -> RGBA and encode PNG in memory
    let mut rgba = bgra;
    for px in rgba.chunks_exact_mut(4) {
        px.swap(0, 2);
        px[3] = 255;
    }

    let mut png_bytes: Vec<u8> = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut png_bytes, width, height);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder
            .write_header()
            .map_err(|e| Answer::server_error(format!("PNG header error: {e}")))?;
        writer
            .write_image_data(&rgba)
            .map_err(|e| Answer::server_error(format!("PNG encode error: {e}")))?;
    }

    let b64 = base64::engine::general_purpose::STANDARD.encode(&png_bytes);
    let payload = json!({
        "account": username,
        "pid": pid,
        "width": width,
        "height": height,
        "png_base64": b64,
    });
    Ok(Answer::ok(payload.to_string()))
}

#[cfg(not(all(target_os = "windows", feature = "window-snapshot")))]
pub(super) async fn frame(ctx: Ctx) -> Outcome {
    check_password(&ctx)?;
    Err(Answer::server_error("Window frame capture is not available in this build"))
}

#[cfg(target_os = "windows")]
pub(super) async fn input(ctx: Ctx, body: String) -> Outcome {
    check_password(&ctx)?;
    let (username, user_id, pid) = resolve_running_client(&ctx)?;
    let action: AgentInputAction = serde_json::from_str(&body)
        .map_err(|e| Answer::bad_request(format!("Invalid agent input JSON: {e}")))?;

    match action {
        AgentInputAction::Key { key, hold_ms } => {
            let hwnd = crate::platform::windows::find_main_window(pid)
                .ok_or_else(|| Answer::text(axum::http::StatusCode::NOT_FOUND, format!("Window not found for {username}")))?;
            crate::platform::windows::focus_window(hwnd);
            std::thread::sleep(std::time::Duration::from_millis(30));
            let hold = hold_ms.clamp(10, 10_000);
            crate::platform::windows::tap_afk_key(&key, hold, || true)
                .map_err(Answer::bad_request)?;
            Ok(Answer::ok(json!({"ok": true, "action": "key", "key": key, "hold_ms": hold}).to_string()))
        }
        AgentInputAction::Click { x_pct, y_pct, hold_ms } => {
            let hwnd = crate::platform::windows::find_main_window(pid)
                .ok_or_else(|| Answer::text(axum::http::StatusCode::NOT_FOUND, format!("Window not found for {username}")))?;
            crate::platform::windows::focus_window(hwnd);
            std::thread::sleep(std::time::Duration::from_millis(30));
            let pt = crate::AfkPoint {
                x_pct: x_pct.clamp(0.0, 1.0),
                y_pct: y_pct.clamp(0.0, 1.0),
            };
            let hold = hold_ms.clamp(10, 5_000);
            crate::platform::windows::click_afk_point(hwnd, pt, hold)
                .map_err(Answer::server_error)?;
            Ok(Answer::ok(json!({"ok": true, "action": "click"}).to_string()))
        }
        AgentInputAction::Focus => {
            let hwnd = crate::platform::windows::find_main_window(pid)
                .ok_or_else(|| Answer::text(axum::http::StatusCode::NOT_FOUND, format!("Window not found for {username}")))?;
            let ok = crate::platform::windows::focus_window(hwnd);
            Ok(Answer::ok(json!({"ok": ok, "action": "focus"}).to_string()))
        }
        AgentInputAction::Move { x, y, width, height } => {
            let hwnd = crate::platform::windows::find_main_window(pid)
                .ok_or_else(|| Answer::text(axum::http::StatusCode::NOT_FOUND, format!("Window not found for {username}")))?;
            let ok = crate::platform::windows::set_window_position(hwnd, x, y, width, height);
            Ok(Answer::ok(json!({"ok": ok, "action": "move"}).to_string()))
        }
        AgentInputAction::TrimMemory => {
            let ok = crate::platform::windows::trim_working_set(pid);
            Ok(Answer::ok(json!({"ok": ok, "action": "trim_memory"}).to_string()))
        }
        AgentInputAction::CpuCap { percent } => {
            let cap = if percent == 0 || percent >= 100 { None } else { Some(percent) };
            let ok = crate::platform::windows::set_job_cpu_cap(pid, cap)
                .map_err(Answer::server_error)?;
            Ok(Answer::ok(json!({"ok": ok, "action": "cpu_cap", "percent": percent}).to_string()))
        }
        AgentInputAction::Close => {
            let ok = crate::platform::windows::tracker().kill_for_user(user_id);
            Ok(Answer::ok(json!({"ok": ok, "action": "close"}).to_string()))
        }
    }
}

#[cfg(not(target_os = "windows"))]
pub(super) async fn input(ctx: Ctx, _body: String) -> Outcome {
    check_password(&ctx)?;
    Err(Answer::server_error("Agent input is only supported on Windows"))
}

pub(super) async fn logs(ctx: Ctx) -> Outcome {
    check_password(&ctx)?;
    let max_lines: usize = ctx
        .params
        .raw(&["Lines", "lines"])
        .and_then(|s| s.parse().ok())
        .unwrap_or(80)
        .clamp(1, 500);

    let account_hint = ctx.params.raw(ACCOUNT).unwrap_or("");
    let mut lines_out: Vec<String> = Vec::new();
    let mut log_file_name = String::new();

    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        let dir = std::path::PathBuf::from(local).join("Roblox").join("logs");
        if let Ok(entries) = std::fs::read_dir(&dir) {
            let mut files: Vec<_> = entries
                .flatten()
                .filter(|e| e.path().extension().and_then(|s| s.to_str()) == Some("log"))
                .filter_map(|e| {
                    let meta = e.metadata().ok()?;
                    let modified = meta.modified().ok()?;
                    Some((modified, e.path()))
                })
                .collect();
            files.sort_by(|a, b| b.0.cmp(&a.0));
            if let Some((_, latest)) = files.first() {
                log_file_name = latest
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("")
                    .to_string();
                if let Ok(raw) = std::fs::read_to_string(latest) {
                    let all: Vec<&str> = raw.lines().collect();
                    let start = all.len().saturating_sub(max_lines);
                    lines_out = all[start..].iter().map(|s| (*s).to_string()).collect();
                }
            }
        }
    }

    let payload = json!({
        "account": account_hint,
        "file": log_file_name,
        "lines": lines_out,
    });
    Ok(Answer::ok(payload.to_string()))
}

pub(super) async fn set_launcher(ctx: Ctx) -> Outcome {
    check_password(&ctx)?;
    let enabled = ctx
        .params
        .raw(&["Fishstrap", "fishstrap"])
        .map(|v| matches!(v.trim().to_ascii_lowercase().as_str(), "1" | "true" | "yes" | "on"))
        .unwrap_or(false);
    let _ = ctx
        .state
        .settings
        .set("General", "UseFishstrapDirect", if enabled { "true" } else { "false" });
    #[cfg(target_os = "windows")]
    crate::platform::windows::set_use_fishstrap_direct(enabled);
    Ok(Answer::ok(json!({"fishstrap_enabled": enabled}).to_string()))
}
