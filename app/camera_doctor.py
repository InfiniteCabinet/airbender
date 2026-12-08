"""Airbender camera doctor - v1.0.0 - 2026-12-08

Troubleshooting for "the webcam is busy":
  * camera_users(): which apps Windows says are using a camera right now (the same record that drives
    the camera-in-use icon: HKCU ...CapabilityAccessManager\\ConsentStore\\webcam, LastUsedTimeStop == 0),
    each cross-checked against running processes, so a stale record (app already gone) is labelled.
  * close_app(path): ends every running process with that exe path.
  * reset_camera_service(): restarts the Windows Camera Frame Server (asks for admin).
  * open_privacy_settings(): Settings > Privacy > Camera.
ctypes + winreg only.
"""
from __future__ import annotations

import ctypes
import os
import winreg
from ctypes import wintypes

KEY = r'Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\webcam'
PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
PROCESS_TERMINATE = 0x0001
k32 = ctypes.WinDLL('kernel32', use_last_error=True)
psapi = ctypes.WinDLL('psapi', use_last_error=True)

FRIENDLY = {
    'obs64.exe': 'OBS Studio', 'zoom.exe': 'Zoom', 'ms-teams.exe': 'Microsoft Teams', 'teams.exe': 'Microsoft Teams',
    'msedge.exe': 'Microsoft Edge', 'chrome.exe': 'Google Chrome', 'firefox.exe': 'Firefox', 'discord.exe': 'Discord',
    'slack.exe': 'Slack', 'skype.exe': 'Skype', 'webex.exe': 'Webex', 'ciscocollabhost.exe': 'Webex', 'brave.exe': 'Brave',
    'opera.exe': 'Opera', 'logitune.exe': 'Logi Tune', 'lghub.exe': 'Logitech G HUB', 'camo.exe': 'Camo',
}
BROWSERS = {'msedge.exe', 'chrome.exe', 'firefox.exe', 'brave.exe', 'opera.exe'}


def running_processes() -> dict[str, list[int]]:
    """lower-case exe path -> pids"""
    arr = (wintypes.DWORD * 8192)()
    got = wintypes.DWORD()
    if not psapi.EnumProcesses(arr, ctypes.sizeof(arr), ctypes.byref(got)):
        return {}
    out: dict[str, list[int]] = {}
    buf = ctypes.create_unicode_buffer(1024)
    for pid in arr[: got.value // ctypes.sizeof(wintypes.DWORD)]:
        h = k32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
        if not h:
            continue
        try:
            n = wintypes.DWORD(len(buf))
            if k32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(n)):
                out.setdefault(buf.value.lower(), []).append(int(pid))
        finally:
            k32.CloseHandle(h)
    return out


def _in_use(key) -> bool:
    try:
        start = winreg.QueryValueEx(key, 'LastUsedTimeStart')[0]
        stop = winreg.QueryValueEx(key, 'LastUsedTimeStop')[0]
    except OSError:
        return False
    return bool(start) and stop == 0


def camera_users() -> list[dict]:
    procs = running_processes()
    me = os.path.abspath(os.sys.executable).lower()
    users = []
    try:
        root = winreg.OpenKey(winreg.HKEY_CURRENT_USER, KEY)
    except OSError:
        return users
    with root:
        for i in range(winreg.QueryInfoKey(root)[0]):
            sub = winreg.EnumKey(root, i)
            with winreg.OpenKey(root, sub) as k:
                if sub == 'NonPackaged':
                    for j in range(winreg.QueryInfoKey(k)[0]):
                        name = winreg.EnumKey(k, j)
                        with winreg.OpenKey(k, name) as kk:
                            if not _in_use(kk):
                                continue
                        path = name.replace('#', '\\')
                        exe = os.path.basename(path).lower()
                        pids = procs.get(path.lower(), [])
                        users.append({'name': FRIENDLY.get(exe, os.path.splitext(os.path.basename(path))[0]), 'path': path,
                                      'running': len(pids), 'browser': exe in BROWSERS,
                                      'airbender': path.lower() == me or exe == 'airbender.exe',
                                      'canClose': bool(pids) and path.lower() != me})
                elif _in_use(k):
                    pretty = sub.split('_')[0].split('.')[-1]
                    users.append({'name': pretty, 'path': sub, 'running': -1, 'browser': False, 'airbender': False, 'canClose': False})
    return users


def close_app(path: str) -> int:
    """End every process running this exe. Returns how many were ended."""
    target = os.path.abspath(path).lower()
    if target == os.path.abspath(os.sys.executable).lower() or os.path.basename(target) == 'airbender.exe':
        return 0
    n = 0
    for pid in running_processes().get(target, []):
        h = k32.OpenProcess(PROCESS_TERMINATE, False, pid)
        if h:
            try:
                if k32.TerminateProcess(h, 1):
                    n += 1
            finally:
                k32.CloseHandle(h)
    return n


def reset_camera_service() -> bool:
    """Restart the Windows Camera Frame Server (fixes a webcam stuck as 'busy' after an app crashed).
    Windows asks for admin (UAC). Runs hidden: no console window."""
    cmd = '/c net stop FrameServerMonitor /y & net stop FrameServer /y & net start FrameServer & net start FrameServerMonitor'
    r = ctypes.windll.shell32.ShellExecuteW(None, 'runas', 'cmd.exe', cmd, None, 0)
    return r > 32


def open_privacy_settings():
    os.startfile('ms-settings:privacy-webcam')
