FROM mcr.microsoft.com/playwright:v1.65.1-noble
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends poppler-utils libreoffice-writer-nogui python3-pip unzip && pip3 install --break-system-packages pdfminer.six==20250506 && rm -rf /var/lib/apt/lists/*
