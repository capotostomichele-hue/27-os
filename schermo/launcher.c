// Runs the copy of schermo_sync.py that installa.sh puts inside this program (reader.h).
// Full Disk Access goes to this program and not to Python, so it only covers this code: changing the script in the
// project folder does not get the permission. A new build has a new signature, so the permission must be given again.
#include <spawn.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include "reader.h"

int main(void) {
    // posix_spawn and not exec: for macOS the responsible process must stay this one
    char *args[] = {"/usr/bin/python3", "-I", "-c", (char *)reader, NULL};
    // a small fixed environment: a variable set by another program cannot change what runs with this permission
    char home[1024];
    const char *h = getenv("HOME");
    if (!h || h[0] != '/' || snprintf(home, sizeof home, "HOME=%s", h) >= (int)sizeof home) { fputs("schermo: HOME\n", stderr); return 1; }
    char *env[] = {home, "PATH=/usr/bin:/bin:/usr/sbin:/sbin", "LANG=en_US.UTF-8", NULL};
    pid_t pid;
    int status, err = posix_spawn(&pid, args[0], NULL, NULL, args, env);
    if (err) { fprintf(stderr, "schermo: %s\n", strerror(err)); return 1; }
    if (waitpid(pid, &status, 0) < 0) return 1;
    return WIFEXITED(status) ? WEXITSTATUS(status) : 1;
}
