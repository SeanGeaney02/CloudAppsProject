Cloud Task Manager
Project Overview
A cloud-hosted Task Manager application developed using Node.js, Express, JavaScript and SQLite.

Features
User registration and login
Create, edit and delete tasks
Task search and filtering
Checklist progress tracking
Task statistics
Technologies
Node.js
Express
HTML, CSS and JavaScript
SQLite
AWS EC2
Nginx
GitHub Actions
Application Architecture
The frontend communicates with the Express backend through REST API requests.

The backend processes requests and stores information in a SQLite database hosted on AWS.

Automated Testing
The application includes 10 automated tests.

Run locally using:

npm test

CI/CD
GitHub Actions automatically runs the tests when changes are pushed to the main branch.

If the tests pass, the application is deployed to AWS using a self-hosted GitHub Actions runner.

Cloud Deployment
The application is hosted on AWS EC2 and uses HTTPS.

Application URL: https://34.254.196.85