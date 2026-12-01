FROM python:3.12-slim
WORKDIR /app
# Standard library only: nothing to install.
COPY scraper.py /app/scraper.py
RUN useradd --system --no-create-home scraper
USER scraper
CMD ["python", "-u", "scraper.py"]
