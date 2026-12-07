FROM node:24-bookworm-slim AS angular
WORKDIR /src
COPY Sensorial/wwwroot/angular/package.json Sensorial/wwwroot/angular/package-lock.json ./
RUN npm ci
COPY Sensorial/wwwroot/angular/ ./
RUN npm run build

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS publish
WORKDIR /src
COPY Sensorial/Sensorial.csproj Sensorial/
RUN dotnet restore Sensorial/Sensorial.csproj
COPY Sensorial/ Sensorial/
COPY --from=angular /src/dist/sensorial/browser/ Sensorial/wwwroot/angular/dist/sensorial/browser/
RUN dotnet publish Sensorial/Sensorial.csproj -c Release --no-restore -o /app

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
ENV PORT=10000 \
    ASPNETCORE_ENVIRONMENT=Production
EXPOSE 10000
COPY --from=publish /app/ ./
USER $APP_UID
ENTRYPOINT ["dotnet", "Sensorial.dll"]
