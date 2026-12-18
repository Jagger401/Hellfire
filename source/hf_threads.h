// Single-threaded stand-ins for <thread>/<mutex>/<condition_variable> on wasm32-wasi.
#pragma once
// Single-threaded stand-in for <thread> on wasm32-wasi (no thread support in libc++).
// A "thread" runs its function to completion inside the constructor.
#include <chrono>
#include <functional>
#include <utility>
namespace std {
class thread {
public:
  thread() noexcept = default;
  template <class F, class... A> explicit thread(F &&f, A &&...a) {
    std::invoke(std::forward<F>(f), std::forward<A>(a)...);
  }
  bool joinable() const noexcept { return false; }
  void join() {}
  void detach() {}
};
namespace this_thread {
template <class R, class P> void sleep_for(const chrono::duration<R, P> &) {}
inline void yield() {}
} // namespace this_thread
} // namespace std
namespace std {
}
#include <mutex>
namespace std {
class mutex { public: void lock() {} void unlock() {} bool try_lock() { return true; } };
} // namespace std
namespace std {
class condition_variable {
public:
  template <class L, class P> void wait(L &, P) {}
  void notify_all() {}
  void notify_one() {}
};
} // namespace std
