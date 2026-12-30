#define _GNU_SOURCE
#include <dlfcn.h>
#include <netinet/in.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
static int (*real_connect)(int, const struct sockaddr *, socklen_t);
static int proxy_port(void) {
    const char *p = getenv("MAESTRO_ADB_PROXY_PORT");
    return p ? atoi(p) : 15037;
}
int connect(int fd, const struct sockaddr *addr, socklen_t len) {
    if (!real_connect) real_connect = dlsym(RTLD_NEXT, "connect");
    if (addr && addr->sa_family == AF_INET && len >= sizeof(struct sockaddr_in)) {
        struct sockaddr_in in;
        memcpy(&in, addr, sizeof(in));
        if (ntohs(in.sin_port) == 5037 && ntohl(in.sin_addr.s_addr) == 0x7f000001) {
            in.sin_port = htons(proxy_port());
            return real_connect(fd, (struct sockaddr *)&in, len);
        }
    }
    if (addr && addr->sa_family == AF_INET6 && len >= sizeof(struct sockaddr_in6)) {
        struct sockaddr_in6 in6;
        memcpy(&in6, addr, sizeof(in6));
        static const unsigned char v4mapped_loopback[16] =
            {0,0,0,0,0,0,0,0,0,0,0xff,0xff,127,0,0,1};
        if (ntohs(in6.sin6_port) == 5037 &&
            memcmp(in6.sin6_addr.s6_addr, v4mapped_loopback, 16) == 0) {
            in6.sin6_port = htons(proxy_port());
            return real_connect(fd, (struct sockaddr *)&in6, len);
        }
    }
    return real_connect(fd, addr, len);
}
