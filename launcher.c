/* Windows x64 portable launcher. Keep Arena's stdin and stdout in this process. */
#include <windows.h>
typedef int (__cdecl *PyMainFn)(int, wchar_t **);
static wchar_t dir[32768], dll[32768], script[32768];
int main(void) {
    DWORD n = GetModuleFileNameW(NULL, dir, 32768);
    if (!n || n >= 32720) ExitProcess(10);
    while (n && dir[n-1] != L'\\') --n;
    dir[n] = 0;
    if (!n || !SetCurrentDirectoryW(dir)) ExitProcess(11);
    lstrcpyW(dll, dir);
    lstrcatW(dll, L"python312.dll");
    lstrcpyW(script, dir);
    lstrcatW(script, L"hellfire.py");
    HMODULE py = LoadLibraryW(dll);
    if (!py) ExitProcess(12);
    PyMainFn run = (PyMainFn)GetProcAddress(py, "Py_Main");
    if (!run) ExitProcess(13);
    wchar_t *args[] = {L"Hellfire03.exe", L"-B", script, NULL};
    ExitProcess((UINT)run(3, args));
}
