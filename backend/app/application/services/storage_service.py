import os
from typing import Optional
import boto3
from botocore.client import Config
from botocore.exceptions import ClientError


class R2StorageService:
    """Servico de armazenamento S3-compativel (Supabase Storage S3 ou Cloudflare R2)."""

    def __init__(self):
        self.custom_endpoint = os.getenv("S3_ENDPOINT_URL", "").strip()
        self.account_id = os.getenv("CLOUDFLARE_R2_ACCOUNT_ID", "").strip()
        self.access_key = (
            os.getenv("S3_ACCESS_KEY_ID", "").strip()
            or os.getenv("CLOUDFLARE_R2_ACCESS_KEY_ID", "").strip()
        )
        self.secret_key = (
            os.getenv("S3_SECRET_ACCESS_KEY", "").strip()
            or os.getenv("CLOUDFLARE_R2_SECRET_ACCESS_KEY", "").strip()
        )
        self.default_bucket = (
            os.getenv("S3_BUCKET", "").strip()
            or os.getenv("CLOUDFLARE_R2_BUCKET", "docflow-documents").strip()
        )
        self.region = (
            os.getenv("S3_REGION", "").strip()
            or ("us-east-1" if self.custom_endpoint else "auto")
        )
        self.endpoint_url = (
            self.custom_endpoint
            if self.custom_endpoint
            else f"https://{self.account_id}.r2.cloudflarestorage.com"
        )

        config_kwargs = {"signature_version": "s3v4"}
        if self.custom_endpoint:
            config_kwargs["s3"] = {"addressing_style": "path"}

        self.s3_client = boto3.client(
            service_name="s3",
            endpoint_url=self.endpoint_url,
            aws_access_key_id=self.access_key,
            aws_secret_access_key=self.secret_key,
            region_name=self.region,
            config=Config(**config_kwargs),
        )

    def upload_file(
        self,
        file_bytes: bytes,
        file_path: str,
        content_type: str = "application/octet-stream",
        bucket_name: Optional[str] = None,
    ) -> str:
        bucket = bucket_name or self.default_bucket
        self.s3_client.put_object(
            Bucket=bucket,
            Key=file_path,
            Body=file_bytes,
            ContentType=content_type,
        )
        return file_path

    def generate_download_url(
        self,
        file_path: str,
        expiration_seconds: int = 3600,
        bucket_name: Optional[str] = None,
    ) -> str:
        bucket = bucket_name or self.default_bucket
        return self.s3_client.generate_presigned_url(
            ClientMethod="get_object",
            Params={"Bucket": bucket, "Key": file_path},
            ExpiresIn=expiration_seconds,
        )

    def delete_file(
        self,
        file_path: str,
        bucket_name: Optional[str] = None,
    ) -> bool:
        bucket = bucket_name or self.default_bucket
        try:
            self.s3_client.delete_object(Bucket=bucket, Key=file_path)
            return True
        except ClientError:
            return False

    def list_buckets(self) -> list:
        response = self.s3_client.list_buckets()
        return [b["Name"] for b in response.get("Buckets", [])]

    def check_connection(self, bucket_name: Optional[str] = None) -> bool:
        bucket = bucket_name or self.default_bucket
        try:
            self.s3_client.head_bucket(Bucket=bucket)
            return True
        except Exception:
            return False
