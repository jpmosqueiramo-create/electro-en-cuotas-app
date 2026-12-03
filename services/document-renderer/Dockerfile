# Build offline from the locally verified P5.7.3 image (verify its ID before building).
FROM cuenta-hogar-p573:carlito
COPY --chown=0:0 identity.py server.py layout.json /opt/document-service/
ENV PYTHONDONTWRITEBYTECODE=1
USER 33:33
ENTRYPOINT ["python3","/opt/document-service/server.py"]
