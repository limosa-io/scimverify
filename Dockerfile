# Use the official Node.js image from the Docker Hub
FROM node:22-alpine

# Create and change to the app directory
WORKDIR /usr/src/app

# Copy package.json and package-lock.json
COPY package*.json ./

# Install app dependencies
# Express and CORS are optional for npm CLI users but required by server.js.
RUN npm ci --omit=dev --ignore-scripts && npm run check:server

# Copy the rest of the application code
COPY . .

# Command to run the server
CMD ["node", "server.js"]