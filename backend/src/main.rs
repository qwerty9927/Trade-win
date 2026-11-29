#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tradewin_backend::run().await
}
