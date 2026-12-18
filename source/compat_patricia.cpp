// Syzygy probing is not available in the browser build: report "no tablebases".
#include <cstdint>
extern "C" {
unsigned TB_LARGEST = 0;
bool tb_init(const char *) { return true; }
void tb_free(void) {}
unsigned tb_probe_wdl_impl(uint64_t, uint64_t, uint64_t, uint64_t, uint64_t, uint64_t, uint64_t, uint64_t, unsigned, bool) { return 0xFFFFFFFF; }
unsigned tb_probe_root_impl(uint64_t, uint64_t, uint64_t, uint64_t, uint64_t, uint64_t, uint64_t, uint64_t, unsigned, unsigned, bool, unsigned *) { return 0xFFFFFFFF; }
}
// No C++ exception runtime on wasm32-wasi; a throw is a fatal engine error.
#include <cstdlib>
#include <cstddef>
extern "C" {
void *__cxa_allocate_exception(size_t) { abort(); }
void __cxa_throw(void *, void *, void (*)(void *)) { abort(); }
}
