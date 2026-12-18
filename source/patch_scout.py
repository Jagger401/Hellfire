"""Adapt HELLFIRE Scout (modified Rodent IV) for a single-threaded WebAssembly reactor.
Search and evaluation code is untouched; only process I/O is replaced."""
import sys,re,pathlib
src=pathlib.Path(sys.argv[1])
def sub(name,old,new,count=1):
    f=src/name;t=f.read_text(errors='surrogateescape')
    if old not in t:raise SystemExit(f'pattern missing in {name}: {old[:50]!r}')
    f.write_text(t.replace(old,new,count),errors='surrogateescape')
# 1. main(): initialise once, do not enter the blocking stdin loop
sub('main.cpp','int main() {','extern "C" void hf_init() {')
sub('main.cpp','    UciLoop();\n}','    UciInit();\n}\nint main(){hf_init();return 0;}')
# 2. UciLoop(): one command per call, position kept in static storage
sub('uci.cpp','''void UciLoop() {

    char command[4096], token[80]; const char *ptr;
    POS p[1];

    setbuf(stdin, NULL);
    setbuf(stdout, NULL);
    p->SetPosition(START_POS);
    Trans.AllocTrans(16);
    for (;;) {
        ReadLine(command, sizeof(command));
        ptr = ParseToken(command, token);
''','''static POS hf_pos[1];
static char hf_line[65536];
extern "C" char *hf_buf() { return hf_line; }
void UciInit() {
    setbuf(stdout, NULL);
    hf_pos->SetPosition(START_POS);
    Trans.AllocTrans(16);
}
extern "C" void hf_cmd() {

    char token[80]; const char *ptr; const char *command = hf_line;
    POS *p = hf_pos;
    {
        ptr = ParseToken(command, token);
''')
sub('uci.cpp','''        } else if (strcmp(token, "quit") == 0)       {
            exit(0);
        }
    }
}''','''        }
    }
    fflush(stdout);
}''')
sub('rodent.h','void UciLoop();','void UciLoop();\nvoid UciInit();')
# 3. no stdin polling during search; the time limit is still checked
sub('util.cpp','bool InputAvailable() {\n','bool InputAvailable() {\n    return false;\n')
print('scout patched')
# 4. no /proc/self/exe on WASI: anchor the data directory at the virtual root
sub('rodenthome.cpp','strcpy(exe_path, "./");','strcpy(exe_path, "/");')
