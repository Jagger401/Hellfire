// Stubs for libc/libc++abi pieces that do not exist on wasm32-wasi.
#include <cstdlib>
#include <cstddef>
extern "C" {
void *__cxa_allocate_exception(size_t) { abort(); }
void __cxa_throw(void *, void *, void (*)(void *)) { abort(); }
struct wordexp_t;
int wordexp(const char *, wordexp_t *, int) { return 1; }
void wordfree(wordexp_t *) {}
}
