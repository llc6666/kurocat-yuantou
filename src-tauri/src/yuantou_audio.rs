use crate::AppState;

#[cfg(windows)]
static HISS_CLIPS: [&[u8]; 4] = [
    include_bytes!("../../src/assets/yuantou/hiss-01.wav"),
    include_bytes!("../../src/assets/yuantou/hiss-02.wav"),
    include_bytes!("../../src/assets/yuantou/hiss-03.wav"),
    include_bytes!("../../src/assets/yuantou/hiss-04.wav"),
];

#[tauri::command]
pub(crate) fn set_yuantou_hiss(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, AppState>,
    clip: Option<usize>,
) -> bool {
    #[cfg(windows)]
    {
        use std::ptr::null;
        use windows_sys::Win32::Media::Audio::{PlaySoundW, SND_ASYNC, SND_MEMORY, SND_NODEFAULT};

        if window.label() != "main" {
            return false;
        }
        let Some(index) = clip else {
            return unsafe { PlaySoundW(null(), std::ptr::null_mut(), 0) } != 0;
        };
        let Ok(settings) = state.settings.lock() else {
            return false;
        };
        if !settings.sound_enabled || settings.cat_breed != "yuantou-maodie" {
            return false;
        }
        let Some(wave) = HISS_CLIPS.get(index) else {
            return false;
        };
        // Windows expects a pointer to the WAV data for SND_MEMORY. The embedded
        // bytes stay alive through natural completion of the asynchronous sound.
        unsafe {
            PlaySoundW(
                wave.as_ptr().cast(),
                std::ptr::null_mut(),
                SND_ASYNC | SND_MEMORY | SND_NODEFAULT,
            ) != 0
        }
    }
    #[cfg(not(windows))]
    {
        let _ = (window, state, clip);
        false
    }
}
