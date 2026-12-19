FROM nginx:1.27-alpine
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY apps/web /usr/share/nginx/html
COPY downloads /usr/share/nginx/download
EXPOSE 80
