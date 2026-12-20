# Warm Route Planner Backend

Local development wrapper around the AWS Lambda handler (`lambda_handler.py`) using Flask, without requiring Docker, SAM Local, or LocalStack.

## Run Locally

```bash
cd backend
python local_server.py
```

The server starts on `http://localhost:3000` (override with `PORT`) and forwards `GET`, `POST`, and `OPTIONS` requests as API Gateway HTTP API v2 events into `lambda_handler`.

In production (deployed via `template.yaml` with AWS SAM), the exact same `lambda_handler.py` runs directly on AWS Lambda behind Amazon API Gateway, DynamoDB, and Amazon Bedrock.
