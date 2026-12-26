# step 1 builds the website, only its finished files are kept
FROM node:26-slim AS website
WORKDIR /website
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
# empty means the api has the same address as the website
ENV VITE_API_URL=
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 WEBSITE_DIR=/app/website
COPY pyproject.toml constraints.txt ./
COPY src ./src
RUN pip install --no-cache-dir -c constraints.txt .
COPY --from=website /website/dist ./website

# a break-in should not get admin rights inside the container
RUN useradd --no-create-home app
USER app

EXPOSE 8000
HEALTHCHECK --start-period=20s CMD ["python", "-c", "import urllib.request as r; r.urlopen('http://127.0.0.1:8000/health', timeout=3)"]
CMD ["uvicorn", "phishtrace.api:app", "--host", "0.0.0.0", "--port", "8000"]
