// OS-level working-set RAM trimming (K32EmptyWorkingSet) and process I/O counters.
// Pages not currently in use are moved to the Windows pagefile; nothing inside
// the Roblox process is altered or closed.

use windows_sys::Win32::System::Threading::{GetProcessIoCounters, IO_COUNTERS};

extern "system" {
    fn K32EmptyWorkingSet(hprocess: HANDLE) -> i32;
}

/// Asks Windows to trim unused RAM pages from `pid`'s working set.
pub fn trim_working_set(pid: u32) -> bool {
    if pid == 0 {
        return false;
    }
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SET_QUOTA, 0, pid);
        if handle.is_null() {
            return false;
        }
        let ok = K32EmptyWorkingSet(handle) != 0;
        CloseHandle(handle);
        ok
    }
}

/// Returns `(read_bytes, write_bytes, other_bytes)` for `pid` via `GetProcessIoCounters`.
/// Useful for external per-client I/O & network activity telemetry without injection.
pub fn process_io_counters(pid: u32) -> Option<(u64, u64, u64)> {
    if pid == 0 {
        return None;
    }
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle.is_null() {
            return None;
        }
        let mut counters: IO_COUNTERS = std::mem::zeroed();
        let ok = GetProcessIoCounters(handle, &mut counters) != 0;
        CloseHandle(handle);
        if ok {
            Some((
                counters.ReadTransferCount,
                counters.WriteTransferCount,
                counters.OtherTransferCount,
            ))
        } else {
            None
        }
    }
}

#[cfg(test)]
mod win_memory_trim_tests {
    use super::*;

    /// PID 0 (System Idle Process) is never touched.
    #[test]
    fn pid_zero_is_never_trimmed() {
        assert!(!trim_working_set(0));
        assert!(process_io_counters(0).is_none());
    }
}
