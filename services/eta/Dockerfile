FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt || true
COPY app ./app
COPY datos ./datos
COPY modelo_eta.ckpt ./
ENV ETA_PUERTO=8001
EXPOSE 8001
CMD ["python", "-m", "app.main"]
