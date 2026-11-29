FROM python:3.12-slim

WORKDIR /app

COPY pyproject.toml ./
COPY src ./src

RUN pip install --no-cache-dir . \
    && useradd --create-home appuser

USER appuser

ENV BIND_ADDR=0.0.0.0:8000
EXPOSE 8000

CMD ["tradewin-backend"]
