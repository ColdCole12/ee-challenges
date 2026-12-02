# syntax=docker/dockerfile:1
#
# Grader image: a pinned ngspice build, the grading CLI and the problems.
# Build from the repository root (scripts/grader.mjs does this for you):
#
#   docker build --platform linux/amd64 -f apps/worker/Dockerfile -t ee-grader .
#
# Determinism: the base image is pinned by digest, ngspice by version and
# checksum, OpenMP is off, and the platform is fixed to linux/amd64.

ARG NODE_IMAGE=node:24-trixie-slim@sha256:83079001d4ca6bf276035aa1c7b819b9542fc87a858a4fdc52ccc014bbf92143

# ── ngspice ───────────────────────────────────────────────────────────────────
FROM ${NODE_IMAGE} AS ngspice
ARG NGSPICE_VERSION=47
ARG NGSPICE_SHA256=894e649651f1838a14095e5a5439e7d3aa63e87ede14d283173fda4fcdef675f
RUN apt-get update \
 && apt-get install -y --no-install-recommends build-essential bison flex curl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /src
RUN curl -fsSL --retry 3 -o ngspice.tar.gz \
      "https://downloads.sourceforge.net/project/ngspice/ng-spice-rework/${NGSPICE_VERSION}/ngspice-${NGSPICE_VERSION}.tar.gz" \
 && echo "${NGSPICE_SHA256}  ngspice.tar.gz" | sha256sum -c - \
 && tar xzf ngspice.tar.gz --strip-components=1 \
 && rm ngspice.tar.gz
# No OpenMP (parallel device evaluation can reorder floating-point sums), no X11,
# readline or OSDI. XSPICE stays on: ngspice 47 doesn't compile without it.
RUN ./configure --prefix=/opt/ngspice --disable-debug --without-x --with-readline=no \
      --disable-openmp --disable-osdi --with-fftw3=no > /tmp/configure.log 2>&1 \
 && make -j"$(nproc)" > /tmp/make.log 2>&1 \
 && make install > /dev/null \
 && /opt/ngspice/bin/ngspice --version | head -2

# ── grading CLI ─────────────────────────────────────────────────────────────────
FROM ${NODE_IMAGE} AS app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/core/package.json packages/core/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter "@repo/worker..."
COPY packages/core packages/core
COPY apps/worker apps/worker
RUN pnpm --filter @repo/worker build

# ── runtime ─────────────────────────────────────────────────────────────────────
FROM ${NODE_IMAGE}
RUN apt-get update \
 && apt-get install -y --no-install-recommends bubblewrap \
 && rm -rf /var/lib/apt/lists/*
COPY --from=ngspice /opt/ngspice /opt/ngspice
COPY --from=app /repo/apps/worker/dist/cli.mjs /app/cli.mjs
COPY problems /app/problems
ARG GRADER_VERSION=dev
ENV NODE_ENV=production \
    NGSPICE_BIN=/opt/ngspice/bin/ngspice \
    NGSPICE_ROOT=/opt/ngspice \
    NGSPICE_VERSION=47 \
    PROBLEMS_DIR=/app/problems \
    SOLUTIONS_DIR=/app/solutions \
    RESULTS_DIR=/app/results \
    GRADER_SANDBOX=bwrap \
    GRADER_VERSION=${GRADER_VERSION}
USER node
WORKDIR /app
ENTRYPOINT ["node", "/app/cli.mjs"]
CMD ["selftest"]
