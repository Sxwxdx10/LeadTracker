# The same major version as the database: pg_dump can't read a newer one
FROM postgres:15-alpine
RUN apk add --no-cache age rclone tar tzdata
# The settings come from the environment
ENV RCLONE_CONFIG=/dev/null
COPY backup.sh restore.sh schedule.sh /usr/local/bin/
ENTRYPOINT []
CMD ["schedule.sh"]
