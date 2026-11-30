@echo off
setlocal EnableDelayedExpansion
title EllipsisProse - Audio Drama Model Downloader
cd /d "%~dp0"

echo ===============================================================================
echo            EllipsisProse Audio Studio - Model Downloader
echo          Breeze 2 TTS + Fish Audio Drama-3 + Whisper Verifier + VAD
echo                 Optional: ACE-Step background music
echo ===============================================================================
echo.

rem ---------------------------------------------------------------------------
rem 1. Determine Target Directory for Audio.cpp models and CLI parameters
rem ---------------------------------------------------------------------------
set "PARAM1=%~1"
set "PARAM2=%~2"
set "NON_INTERACTIVE=0"
set "CLI_CHOICE="

rem Check if first param is a direct choice number (1-7), "all", "q3", "q2", or "music"
if "%PARAM1%"=="1" (set "CLI_CHOICE=1" & set "NON_INTERACTIVE=1" & set "TARGET_DIR=")
if "%PARAM1%"=="2" (set "CLI_CHOICE=2" & set "NON_INTERACTIVE=1" & set "TARGET_DIR=")
if "%PARAM1%"=="3" (set "CLI_CHOICE=3" & set "NON_INTERACTIVE=1" & set "TARGET_DIR=")
if "%PARAM1%"=="4" (set "CLI_CHOICE=4" & set "NON_INTERACTIVE=1" & set "TARGET_DIR=")
if "%PARAM1%"=="5" (set "CLI_CHOICE=5" & set "NON_INTERACTIVE=1" & set "TARGET_DIR=")
if "%PARAM1%"=="6" (set "CLI_CHOICE=6" & set "NON_INTERACTIVE=1" & set "TARGET_DIR=")
if "%PARAM1%"=="7" (set "CLI_CHOICE=7" & set "NON_INTERACTIVE=1" & set "TARGET_DIR=")
if /i "%PARAM1%"=="music" (set "CLI_CHOICE=7" & set "NON_INTERACTIVE=1" & set "TARGET_DIR=")
if /i "%PARAM1%"=="q3" (set "CLI_CHOICE=5" & set "NON_INTERACTIVE=1" & set "TARGET_DIR=")
if /i "%PARAM1%"=="q2" (set "CLI_CHOICE=6" & set "NON_INTERACTIVE=1" & set "TARGET_DIR=")
if /i "%PARAM1%"=="all" (set "CLI_CHOICE=1" & set "NON_INTERACTIVE=1" & set "TARGET_DIR=")

if not defined CLI_CHOICE if defined PARAM1 (
    set "TARGET_DIR=%PARAM1%"
    if "%PARAM2%"=="1" (set "CLI_CHOICE=1" & set "NON_INTERACTIVE=1")
    if "%PARAM2%"=="2" (set "CLI_CHOICE=2" & set "NON_INTERACTIVE=1")
    if "%PARAM2%"=="3" (set "CLI_CHOICE=3" & set "NON_INTERACTIVE=1")
    if "%PARAM2%"=="4" (set "CLI_CHOICE=4" & set "NON_INTERACTIVE=1")
    if "%PARAM2%"=="5" (set "CLI_CHOICE=5" & set "NON_INTERACTIVE=1")
    if "%PARAM2%"=="6" (set "CLI_CHOICE=6" & set "NON_INTERACTIVE=1")
    if "%PARAM2%"=="7" (set "CLI_CHOICE=7" & set "NON_INTERACTIVE=1")
    if /i "%PARAM2%"=="music" (set "CLI_CHOICE=7" & set "NON_INTERACTIVE=1")
    if /i "%PARAM2%"=="q3" (set "CLI_CHOICE=5" & set "NON_INTERACTIVE=1")
    if /i "%PARAM2%"=="q2" (set "CLI_CHOICE=6" & set "NON_INTERACTIVE=1")
    if /i "%PARAM2%"=="all" (set "CLI_CHOICE=1" & set "NON_INTERACTIVE=1")
)

set "LOCAL_CFG=%~dp0backends.local.cmd"

if not defined TARGET_DIR (
    if exist "%LOCAL_CFG%" (
        for /f "usebackq tokens=1,* delims==" %%A in ("%LOCAL_CFG%") do (
            set "LINE_KEY=%%A"
            set "LINE_KEY=!LINE_KEY:"=!"
            if /i "!LINE_KEY!"=="set AUDIOCPP_DIR" set "TARGET_DIR=%%~B"
        )
    )
)

if not defined TARGET_DIR if defined ELLIPSISPROSE_AUDIOCPP_DIR (
    set "TARGET_DIR=%ELLIPSISPROSE_AUDIOCPP_DIR%"
)

if not defined TARGET_DIR (
    set "TARGET_DIR=%~dp0audiocpp"
)

rem Strip trailing slashes/quotes
if "!TARGET_DIR:~-1!."=="\." set "TARGET_DIR=!TARGET_DIR:~0,-1!"
if "!TARGET_DIR:~-1!."=="/." set "TARGET_DIR=!TARGET_DIR:~0,-1!"
set "TARGET_DIR=!TARGET_DIR:"=!"

echo Target Directory: "%TARGET_DIR%"
echo Models will be placed in: "%TARGET_DIR%\models"
echo.

rem ---------------------------------------------------------------------------
rem 2. Verify curl is available
rem ---------------------------------------------------------------------------
where curl >nul 2>nul
if errorlevel 1 (
    echo [ERROR] curl.exe was not found on your system PATH.
    echo Windows 10/11 includes curl by default. Please install curl or add it to PATH.
    pause
    exit /b 1
)

rem ---------------------------------------------------------------------------
rem 3. Interactive Menu
rem ---------------------------------------------------------------------------
:menu
if defined CLI_CHOICE (
    set "CHOICE=%CLI_CHOICE%"
    set "CLI_CHOICE="
    goto :process_choice
)
echo -------------------------------------------------------------------------------
echo Select download option:
echo.
echo   [1] Download ALL Models (~28.3 GB total - Full Audio Drama Studio)
echo       - Wave 1: Breeze 2 TTS Q8_0 (~5.1 GB)
echo       - Wave 2: Fish Audio Drama-3 MoE Backbone Q4_K_S (~23.0 GB)
echo       - Wave 3: Whisper Base ASR Q8_0 + VAD (~155 MB)
echo.
echo   [2] Wave 1 Only: Breeze 2 TTS (Voice Design + Narration, ~5.1 GB)
echo   [3] Wave 2 Only: Fish Audio Drama-3 Q4_K_S (Default Dialogue Engine, ~23.0 GB)
echo   [4] Wave 3 Only: Whisper Verifier + VAD (Silence Trimming ^& ASR, ~155 MB)
echo   [5] Wave 2 Alt:  Fish Audio Drama-3 Q3_K_S (~19.0 GB - Faster on 12-16 GB VRAM)
echo   [6] Wave 2 Alt:  Fish Audio Drama-3 Q2_K (~15.9 GB - Fastest / Lowest VRAM)
echo   [7] Optional:    ACE-Step 1.5 XL Turbo (Background Music, ~10.7 GB - not part of ALL)
echo   [8] Change Target Directory
echo   [9] Exit
echo -------------------------------------------------------------------------------
set /p "CHOICE=Enter choice [1-9] (Default is 1): "
if not defined CHOICE set "CHOICE=1"

:process_choice
if "%CHOICE%"=="1" goto :download_all
if "%CHOICE%"=="2" goto :download_wave1
if "%CHOICE%"=="3" goto :download_wave2
if "%CHOICE%"=="4" goto :download_wave3
if "%CHOICE%"=="5" goto :download_wave2_q3
if "%CHOICE%"=="6" goto :download_wave2_q2
if "%CHOICE%"=="7" goto :download_music
if "%CHOICE%"=="8" goto :change_dir
if "%CHOICE%"=="9" goto :done

echo Invalid selection. Please choose 1 to 9.
echo.
goto :menu

:change_dir
echo.
set /p "NEW_DIR=Enter custom directory path for Audio.cpp (or leave blank to cancel): "
if defined NEW_DIR (
    set "TARGET_DIR=%NEW_DIR:"=%"
    echo Updated target to: "!TARGET_DIR!"
)
echo.
goto :menu

rem ---------------------------------------------------------------------------
rem Download Routines
rem ---------------------------------------------------------------------------
:download_all
call :do_wave1
call :do_wave2
call :do_wave3
goto :finished

:download_wave1
call :do_wave1
goto :finished

:download_wave2
call :do_wave2
goto :finished

:download_wave3
call :do_wave3
goto :finished

:download_wave2_q3
call :do_wave2_q3
goto :finished

:download_wave2_q2
call :do_wave2_q2
goto :finished

:download_music
call :do_music
goto :finished

rem ---------------------------------------------------------------------------
rem Wave 1: Breeze 2 TTS
rem ---------------------------------------------------------------------------
:do_wave1
echo.
echo ===============================================================================
echo [WAVE 1] Downloading Breeze 2 TTS Models
echo ===============================================================================
set "W1_DIR=%TARGET_DIR%\models\Breeze-TTS-2-GGUF"
if not exist "%W1_DIR%" mkdir "%W1_DIR%"

rem Audio.cpp's own Breeze 2 package: one file holding the model, codec and config.
rem Files of the same name built for other Breeze runtimes do not load in Audio.cpp.
call :download_file "https://huggingface.co/audio-cpp/audio.cpp-gguf/resolve/main/Breeze-TTS-2-GGUF/breeze-tts-2-q8_0.gguf" "%W1_DIR%\breeze-tts-2-q8_0.gguf" "Breeze 2 TTS (Q8_0, ~5.1 GB)"

exit /b 0

rem ---------------------------------------------------------------------------
rem Wave 2: Fish Audio Drama-3 Multi-Speaker Dialogue
rem ---------------------------------------------------------------------------
:do_wave2
echo.
echo ===============================================================================
echo [WAVE 2] Downloading Fish Audio Drama-3 Dialogue Model
echo ===============================================================================
set "W2_DIR=%TARGET_DIR%\models\Drama-3-GGUF"
if not exist "%W2_DIR%" mkdir "%W2_DIR%"

rem Fish Audio Drama-3 MoE Backbone (8bit, Q4_K_S experts, bundled codec)
call :download_file "https://huggingface.co/Jmica/Drama-3-GGUF/resolve/main/drama-3-backbone-8bit-experts-Q4_K_S.gguf" "%W2_DIR%\drama-3-backbone-8bit-experts-Q4_K_S.gguf" "Fish Audio Drama-3 Backbone (Q4_K_S MoE, ~23.0 GB)"

exit /b 0

:do_wave2_q3
echo.
echo ===============================================================================
echo [WAVE 2 ALT] Downloading Fish Audio Drama-3 Dialogue Model (Q3_K_S)
echo ===============================================================================
set "W2_DIR=%TARGET_DIR%\models\Drama-3-GGUF"
if not exist "%W2_DIR%" mkdir "%W2_DIR%"

call :download_file "https://huggingface.co/Jmica/Drama-3-GGUF/resolve/main/drama-3-backbone-8bit-experts-Q3_K_S.gguf" "%W2_DIR%\drama-3-backbone-8bit-experts-Q3_K_S.gguf" "Fish Audio Drama-3 Backbone (Q3_K_S MoE, ~19.0 GB)"

exit /b 0

:do_wave2_q2
echo.
echo ===============================================================================
echo [WAVE 2 ALT] Downloading Fish Audio Drama-3 Dialogue Model (Q2_K)
echo ===============================================================================
set "W2_DIR=%TARGET_DIR%\models\Drama-3-GGUF"
if not exist "%W2_DIR%" mkdir "%W2_DIR%"

call :download_file "https://huggingface.co/Jmica/Drama-3-GGUF/resolve/main/drama-3-backbone-8bit-experts-Q2_K.gguf" "%W2_DIR%\drama-3-backbone-8bit-experts-Q2_K.gguf" "Fish Audio Drama-3 Backbone (Q2_K MoE, ~15.9 GB)"

exit /b 0

rem ---------------------------------------------------------------------------
rem Wave 3: Whisper Verifier + VAD
rem ---------------------------------------------------------------------------
:do_wave3
echo.
echo ===============================================================================
echo [WAVE 3] Downloading Whisper Verifier + VAD Models
echo ===============================================================================
set "W3_WHISPER_DIR=%TARGET_DIR%\models\whisper"
set "W3_VAD_DIR=%TARGET_DIR%\models\vad"
if not exist "%W3_WHISPER_DIR%" mkdir "%W3_WHISPER_DIR%"
if not exist "%W3_VAD_DIR%" mkdir "%W3_VAD_DIR%"

rem 1. Whisper Base Q8_0
call :download_file "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en-q8_0.bin" "%W3_WHISPER_DIR%\whisper-base.en-q8_0.gguf" "Whisper Base ASR Verifier (Q8_0, ~140 MB)"

rem 2. Earshot / Silero VAD
call :download_file "https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v6.2.0.bin" "%W3_VAD_DIR%\earshot-vad-f16.gguf" "VAD Silence Boundary Model (~15 MB)"

exit /b 0

rem ---------------------------------------------------------------------------
rem Wave 4 (optional): ACE-Step background music
rem ---------------------------------------------------------------------------
:do_music
echo.
echo ===============================================================================
echo [WAVE 4] Downloading ACE-Step 1.5 XL Turbo Music Model
echo ===============================================================================
set "W4_DIR=%TARGET_DIR%\models\ACE-Step1.5-GGUF\xl-turbo-q8dit"
if not exist "%W4_DIR%" mkdir "%W4_DIR%"

rem Audio.cpp's XL Turbo package: Q8 music model with a full-precision planner, in one file.
rem This is the repository Audio.cpp's own model list names for the XL packages.
call :download_file "https://huggingface.co/CaptainArni/audio.cpp-gguf/resolve/main/ACE-Step1.5-GGUF/xl-turbo-q8dit/ace-step-1.5-xl-turbo-q8dit.gguf" "%W4_DIR%\ace-step-1.5-xl-turbo-q8dit.gguf" "ACE-Step 1.5 XL Turbo (Q8 DiT, ~10.7 GB)"

exit /b 0

rem ---------------------------------------------------------------------------
rem Helper: Download with curl (resumable)
rem ---------------------------------------------------------------------------
:download_file
set "SRC_URL=%~1"
set "DST_FILE=%~2"
set "DESC=%~3"

echo.
echo --- %DESC% ---
echo Destination: "%DST_FILE%"

if exist "%DST_FILE%" (
    for %%F in ("%DST_FILE%") do set "FILE_SIZE=%%~zF"
    if !FILE_SIZE! gtr 1048576 (
        echo File already exists (!FILE_SIZE! bytes^).
        echo Resuming / checking integrity with server...
    )
)

rem curl options:
rem   -f: fail fast on HTTP errors
rem   -L: follow redirects (Hugging Face 302 -> CDN)
rem   -C -: resume partial downloads automatically
rem   --retry: retry up to 5 times on connection drops
rem   --retry-delay: 3 seconds between retries
rem   -#: progress bar
curl.exe -f -L -C - --retry 5 --retry-delay 3 -# -o "%DST_FILE%" "%SRC_URL%"

if errorlevel 1 (
    echo [WARNING] Download encountered an issue for: "%DESC%"
    echo If the transfer was interrupted, run this script again to resume.
) else (
    echo [SUCCESS] "%DESC%" is ready.
)
exit /b 0

rem ---------------------------------------------------------------------------
rem Summary & Completion
rem ---------------------------------------------------------------------------
:finished
echo.
echo ===============================================================================
echo                          Download Summary
echo ===============================================================================
echo.
echo Checking model files in: "%TARGET_DIR%\models"
echo.

set "MISSING=0"

rem Check Wave 1
if exist "%TARGET_DIR%\models\Breeze-TTS-2-GGUF\breeze-tts-2-q8_0.gguf" (
    echo [OK] Wave 1: models\Breeze-TTS-2-GGUF\breeze-tts-2-q8_0.gguf
) else (
    echo [MISSING] Wave 1: models\Breeze-TTS-2-GGUF\breeze-tts-2-q8_0.gguf
    set /a MISSING+=1
)

rem Check Wave 2
if exist "%TARGET_DIR%\models\Drama-3-GGUF\drama-3-backbone-8bit-experts-Q4_K_S.gguf" (
    echo [OK] Wave 2: models\Drama-3-GGUF\drama-3-backbone-8bit-experts-Q4_K_S.gguf
) else (
    echo [MISSING] Wave 2: models\Drama-3-GGUF\drama-3-backbone-8bit-experts-Q4_K_S.gguf
    set /a MISSING+=1
)
if exist "%TARGET_DIR%\models\Drama-3-GGUF\drama-3-backbone-8bit-experts-Q3_K_S.gguf" (
    echo [OK] Wave 2 Alt: models\Drama-3-GGUF\drama-3-backbone-8bit-experts-Q3_K_S.gguf
)
if exist "%TARGET_DIR%\models\Drama-3-GGUF\drama-3-backbone-8bit-experts-Q2_K.gguf" (
    echo [OK] Wave 2 Alt: models\Drama-3-GGUF\drama-3-backbone-8bit-experts-Q2_K.gguf
)

rem Check Wave 3
if exist "%TARGET_DIR%\models\whisper\whisper-base.en-q8_0.gguf" (
    echo [OK] Wave 3: models\whisper\whisper-base.en-q8_0.gguf
) else (
    echo [MISSING] Wave 3: models\whisper\whisper-base.en-q8_0.gguf
    set /a MISSING+=1
)
if exist "%TARGET_DIR%\models\vad\earshot-vad-f16.gguf" (
    echo [OK] Wave 3: models\vad\earshot-vad-f16.gguf
) else (
    echo [MISSING] Wave 3: models\vad\earshot-vad-f16.gguf
    set /a MISSING+=1
)

rem Check Wave 4 (optional, never counted as missing)
if exist "%TARGET_DIR%\models\ACE-Step1.5-GGUF\xl-turbo-q8dit\ace-step-1.5-xl-turbo-q8dit.gguf" (
    echo [OK] Music: models\ACE-Step1.5-GGUF\xl-turbo-q8dit\ace-step-1.5-xl-turbo-q8dit.gguf
)

echo.
if !MISSING! equ 0 (
    echo All requested models are present and ready!
) else (
    echo Note: !MISSING! model file^(s^) are not present. Run this script again to download them.
)

rem The models need the Audio.cpp server program to run them. Install it if it is missing.
echo.
where node >nul 2>nul
if errorlevel 1 (
    echo [WARNING] Node.js was not found, so the Audio.cpp server could not be installed.
    echo Install Node 20.19+ from https://nodejs.org and run this script again.
) else (
    node "%~dp0scripts\setup-audiocpp.cjs"
)

echo.
echo Next steps:
echo   1. Launch the app with "Launch EllipsisProse.bat".
echo   2. In EllipsisProse Settings, select Audio Drama backend: "Audio.cpp (Local Hybrid Studio)".
echo   3. For background music, turn on "Background music" in the same Settings tab.
echo.

:done
if "%NON_INTERACTIVE%"=="1" (
    endlocal
    exit /b 0
)
echo Press any key to exit...
pause >nul
endlocal
