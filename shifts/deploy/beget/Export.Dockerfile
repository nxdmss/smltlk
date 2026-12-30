FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends age python3 \
    && rm -rf /var/lib/apt/lists/*
COPY snapshot.py /opt/snapshot.py
USER 1000:1000
ENTRYPOINT ["python3","-B","/opt/snapshot.py"]
