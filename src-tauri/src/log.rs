//! The engine's messages in the system's log, in builds for development only. A
//! released app writes none: other tools can read that log, and an error may
//! name an address.

pub fn init() {
    #[cfg(debug_assertions)]
    {
        let filter = tracing_subscriber::EnvFilter::new("info,html5ever=off,markup5ever=off");
        let log = tracing_subscriber::fmt()
            .with_env_filter(filter)
            .with_ansi(false)
            .without_time();
        #[cfg(target_os = "android")]
        let _ = log.with_writer(|| android::Line).try_init();
        #[cfg(not(target_os = "android"))]
        let _ = log.with_writer(std::io::stderr).try_init();
    }
}

#[cfg(all(debug_assertions, target_os = "android"))]
mod android {
    use std::ffi::{c_char, c_int, CString};

    #[link(name = "log")]
    extern "C" {
        fn __android_log_write(priority: c_int, tag: *const c_char, text: *const c_char) -> c_int;
    }

    pub struct Line;

    impl std::io::Write for Line {
        fn write(&mut self, bytes: &[u8]) -> std::io::Result<usize> {
            let text = String::from_utf8_lossy(bytes).trim_end().replace('\0', "");
            if let Ok(text) = CString::new(text) {
                // SAFETY: both are valid C strings for the length of the call. 4 is "info".
                unsafe { __android_log_write(4, c"SlimEmail".as_ptr(), text.as_ptr()) };
            }
            Ok(bytes.len())
        }

        fn flush(&mut self) -> std::io::Result<()> {
            Ok(())
        }
    }
}
