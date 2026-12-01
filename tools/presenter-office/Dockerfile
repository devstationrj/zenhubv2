FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends libreoffice-writer libreoffice-impress libreoffice-calc fonts-liberation fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
ENV HOME=/tmp
USER 10001:10001
ENTRYPOINT ["libreoffice","-env:UserInstallation=file:///tmp/lo-profile","--headless","--nologo","--nodefault","--nofirststartwizard","--norestore","--convert-to","pdf","--outdir","/out"]
