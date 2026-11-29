FROM rust:1.100-slim-bookworm AS build
WORKDIR /app
# Cache dependency builds separately from source changes.
COPY Cargo.toml Cargo.lock ./
RUN mkdir src && echo "fn main() {}" > src/main.rs && touch src/lib.rs \
    && cargo build --release --locked && rm -rf src
COPY src ./src
RUN touch src/main.rs src/lib.rs && cargo build --release --locked

FROM debian:bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home appuser
COPY --from=build /app/target/release/tradewin-backend /usr/local/bin/tradewin-backend
USER appuser
ENV BIND_ADDR=0.0.0.0:8000
EXPOSE 8000
CMD ["tradewin-backend"]
