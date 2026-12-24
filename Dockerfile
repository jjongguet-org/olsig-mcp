FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY bin ./bin
COPY src ./src
RUN addgroup -S mcp && adduser -S mcp -G mcp
USER mcp
ENV OLSIG_MCP_URL=https://olsig.io/mcp
ENTRYPOINT ["node", "/app/bin/olsig-mcp.mjs"]
