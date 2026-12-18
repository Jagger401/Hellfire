"""Adapt Patricia 5.1 for a single-threaded WebAssembly reactor.
Search is unchanged. Changes: command-at-a-time UCI entry, C23 #embed for the nets
(no assembler .incbin on wasm), and a wasm SIMD path for the SCReLU output layer that
mirrors the AVX2 arithmetic."""
import sys,pathlib
src=pathlib.Path(sys.argv[1])
def sub(name,old,new,count=1,last=False):
    f=src/name;t=f.read_text()
    if old not in t:raise SystemExit(f'pattern missing in {name}: {old[:50]!r}')
    if last:
        i=t.rindex(old);t=t[:i]+new+t[i+len(old):]
    else:t=t.replace(old,new,count)
    f.write_text(t)
sub('uci.h','''void uci(ThreadInfo &thread_info, Position &position) {
  setvbuf(stdin, NULL, _IONBF, 0);
  setvbuf(stdout, NULL, _IONBF, 0);

  printf("Patricia Chess Engine, written by Adam Kulju\\n\\n\\n");

  new_game(thread_info, TT);
  set_board(position, thread_info,
            "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");

  std::string input;

  std::thread s;

  while (getline(std::cin, input)) {
''','''static std::thread s;
void uci_init(ThreadInfo &thread_info, Position &position) {
  setvbuf(stdout, NULL, _IONBF, 0);
  new_game(thread_info, TT);
  set_board(position, thread_info,
            "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
}
void uci_command(ThreadInfo &thread_info, Position &position,
                 const std::string &input) {
  do {
''')
sub('uci.h','    }\n  }\n}','    }\n  } while (0);\n}',last=True)
sub('patricia.cpp','int main(int argc, char *argv[]) {\n  Position position;\n  std::unique_ptr<ThreadInfo> thread_info = std::make_unique<ThreadInfo>();',
'''static Position position;
static std::unique_ptr<ThreadInfo> thread_info;
static char hf_line[65536];
extern "C" char *hf_buf() { return hf_line; }
extern "C" void hf_cmd() { uci_command(*thread_info, position, hf_line); fflush(stdout); }
extern "C" void hf_init() {
  thread_info = std::make_unique<ThreadInfo>();
  init_LMR();
  init_bbs();
  uci_init(*thread_info, position);
}
int main(int argc, char *argv[]) {
  hf_init();''')
sub('patricia.cpp','  uci(*thread_info, position);','')
# nets: C23 #embed instead of assembler .incbin
t=(src/'nnue.h').read_text()
a=t.index('INCBIN(nnue, ');b=t.index('\n',t.index('INCBIN(nnue3, '))
t=t[:a]+'''alignas(64) const unsigned char g_nnueData[] = {
#embed "../nets/fingolfin.nnue"
};
alignas(64) const unsigned char g_nnue2Data[] = {
#embed "../nets/finarfin.nnue"
};
alignas(64) const unsigned char g_nnue3Data[] = {
#embed "../nets/feanor.nnue"
};'''+t[b:]
t=t.replace('#define INCBIN_PREFIX g_\n#include "incbin.h"\n#undef INCBIN_ALIGNMENT\n#define INCBIN_ALIGNMENT 64','')
# wasm SIMD for the output layer; same integer arithmetic as the AVX2 branch
old='''#else
  int64_t sum = 0;
  for (size_t i = 0; i < LAYER1_SIZE; ++i) {'''
new='''#elif defined(__wasm_simd128__)
  const v128_t lo = wasm_i16x8_splat(SCRELU_MIN), hi = wasm_i16x8_splat(SCRELU_MAX);
  v128_t s0 = wasm_i32x4_splat(0), s1 = wasm_i32x4_splat(0);
  for (size_t i = 0; i < LAYER1_SIZE; i += 8) {
    v128_t a = wasm_i16x8_min(wasm_i16x8_max(wasm_v128_load(&us[i]), lo), hi);
    v128_t b = wasm_i16x8_min(wasm_i16x8_max(wasm_v128_load(&them[i]), lo), hi);
    s0 = wasm_i32x4_add(s0, wasm_i32x4_dot_i16x8(wasm_i16x8_mul(a, wasm_v128_load(&weights[i])), a));
    s1 = wasm_i32x4_add(s1, wasm_i32x4_dot_i16x8(wasm_i16x8_mul(b, wasm_v128_load(&weights[LAYER1_SIZE + i])), b));
  }
  s0 = wasm_i32x4_add(s0, s1);
  return static_cast<int64_t>(wasm_i32x4_extract_lane(s0, 0) + wasm_i32x4_extract_lane(s0, 1) +
                              wasm_i32x4_extract_lane(s0, 2) + wasm_i32x4_extract_lane(s0, 3));
#else
  int64_t sum = 0;
  for (size_t i = 0; i < LAYER1_SIZE; ++i) {'''
assert old in t;t=t.replace(old,new)
t=t.replace('#include "simd.h"','#include "simd.h"\n#if defined(__wasm_simd128__)\n#include <wasm_simd128.h>\n#endif')
(src/'nnue.h').write_text(t)
print('patricia patched')
