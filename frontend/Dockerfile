# Stage 1: Build the React application
FROM node:18-alpine AS builder

WORKDIR /app

# Copy package descriptors
COPY package*.json ./

# Install dependencies with legacy-peer-deps to ignore peer version warnings
RUN npm install --legacy-peer-deps

# Copy frontend source files
COPY . .

# Build production bundles
RUN npm run build

# Stage 2: Serve using Nginx
FROM nginx:alpine

# Copy built assets to nginx server root
COPY --from=builder /app/dist /usr/share/nginx/html

# Expose port (standard HTTP port served by default configuration)
EXPOSE 80

# Run Nginx in foreground
CMD ["nginx", "-g", "daemon off;"]
