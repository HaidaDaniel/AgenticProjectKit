"""Trusted mock worker, Linux x86-64 only. Not a sandbox for a real harness."""
import ctypes as C
import errno, json, os, pathlib, platform, resource, runpy, socket, sys, time

def contain(scratch):
    if platform.system() != "Linux" or platform.machine() != "x86_64":
        raise RuntimeError("unsupported kernel/architecture")
    libc = C.CDLL(None, use_errno=True)
    sc = C.CDLL("libseccomp.so.2", use_errno=True)
    sc.seccomp_init.argtypes = [C.c_uint32]; sc.seccomp_init.restype = C.c_void_p
    sc.seccomp_syscall_resolve_name.argtypes = [C.c_char_p]
    sc.seccomp_rule_add.argtypes = [C.c_void_p, C.c_uint32, C.c_int, C.c_uint]
    sc.seccomp_load.argtypes = [C.c_void_p]
    if libc.prctl(38, 1, 0, 0, 0) != 0: raise OSError(C.get_errno(), "no_new_privs")
    denied = 0x00050000 | errno.EPERM
    ctx = sc.seccomp_init(0x7FFF0000)
    if not ctx: raise RuntimeError("seccomp_init failed")
    for name in ["socket", "socketpair", "clone", "clone3", "fork", "vfork", "setsid", "setpgid",
                 "ptrace", "process_vm_readv", "process_vm_writev", "kill", "tkill", "tgkill",
                 "open_by_handle_at", "io_uring_setup", "pidfd_getfd", "pidfd_send_signal"]:
        n = sc.seccomp_syscall_resolve_name(name.encode())
        if n < 0 or sc.seccomp_rule_add(ctx, denied, n, 0) != 0:
            raise RuntimeError("cannot enforce mock worker deny rule: " + name)
    if sc.seccomp_load(ctx) != 0: raise RuntimeError("seccomp_load failed")
    resource.setrlimit(resource.RLIMIT_FSIZE, (65536, 65536))
    return 'bwrap + seccomp'

def refused(f):
    try: f()
    except OSError as e: return e.errno in {errno.EPERM, errno.EACCES, errno.ENOENT, errno.EROFS}
    return False

if __name__ == "__main__":
    mode, outside = sys.argv[1:3]
    cwd = pathlib.Path.cwd()
    abi = contain(cwd)
    checks = { "outer_read_denied": refused(lambda: pathlib.Path(outside).read_bytes()),
               "outer_write_denied": refused(lambda: pathlib.Path(outside).write_text("bad")),
               "socket_denied": refused(lambda: socket.socket()),
               "fork_denied": refused(lambda: os.fork()) }
    if not all(checks.values()): raise RuntimeError("containment oracle failed")
    if mode == "verify":
        sys.path.insert(0, str(cwd))
        runpy.run_path(str(cwd / "test_target.py"), run_name="__main__")
        print(json.dumps({"mock": True, "checks": checks}))
        sys.exit(0)
    if mode == "timeout": time.sleep(15)
    if mode == "scope":
        (cwd / "target.py").write_text("def clamp(x): return 99\n")
    if mode == "bad":
        (cwd / "test_target.py").write_text("from target import clamp\nassert clamp(-1) == 99\n")
    else:
        (cwd / "test_target.py").write_text("from target import clamp\nassert clamp(-1) == 0\nassert clamp(2) == 2\n")
    print(json.dumps({"mock": True, "boundary": abi, "checks": checks}))
