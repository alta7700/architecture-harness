FROM node:24.18.0-bookworm@sha256:5711a0d445a1af54af9589066c646df387d1831a608226f4cd694fc59e745059
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/browser-cache
RUN apt-get update && apt-get install -y --no-install-recommends postgresql-client util-linux \
 && npm install --prefix /opt/browser --ignore-scripts --no-audit --no-fund playwright@1.63.0 \
 && /opt/browser/node_modules/.bin/playwright install --with-deps chromium \
 && chmod -R a+rX /opt/browser /opt/browser-cache && rm -rf /var/lib/apt/lists/*
